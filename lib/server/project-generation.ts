import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getProjectGenerator } from "@/lib/ai/provider";
import { PROJECT_GENERATION_PROMPT_VERSION } from "@/lib/ai/project-generation";
import { generatedProjectBundleSchema } from "@/lib/ai/project-generation";
import { generationLeaseMs } from "@/lib/ai/generation-retry";
import { replaceProjectFilesSchema, type ReplaceProjectFilesInput } from "@/lib/project-assessments/contracts";
import { type PublicUser } from "@/lib/auth/contracts";
import { assertCanGenerateAssessments, assertScope } from "@/lib/server/authoring";
import { bumpProjectAssessmentRevision, contentDigest, getProjectDraft, validateFiles } from "@/lib/server/project-assessments/drafts";
import { db } from "@/lib/server/db";
import { ApiError } from "@/lib/server/http";

const generationRequestSchema = z.object({
  revision: z.number().int().positive(),
  prompt: z.string().trim().min(1).max(16000),
}).strict();
const jobInclude = { projectDraft: { include: { assessmentVersion: { include: { assessment: { include: { organization: true } } } } } } } satisfies Prisma.ProjectGenerationJobInclude;
export async function enqueueProjectGeneration(user: PublicUser, draftId: string, unknownInput: unknown) {
  assertCanGenerateAssessments(user);
  const parsed = generationRequestSchema.safeParse(unknownInput);
  if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid project generation request.");
  const prompt = parsed.data.prompt.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (!prompt) throw new ApiError(400, "Enter a project brief before generating.");
  const generator = getProjectGenerator();
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "ProjectDraft" WHERE id=${draftId}::uuid FOR UPDATE`;
    const draft = await tx.projectDraft.findUnique({ where: { id: draftId }, include: { assessmentVersion: { include: { assessment: true } } } });
    if (!draft || draft.assessmentVersion.assessment.archivedAt) throw new ApiError(404, "Project draft not found.");
    await assertScope(tx, user.id, draft.assessmentVersion.assessment.organizationId, draft.assessmentVersion.assessment.ownerId);
    if (draft.state !== "DRAFT" || draft.assessmentVersion.state !== "DRAFT") throw new ApiError(409, "Generate only into an editable assessment draft.");
    if (draft.revision !== parsed.data.revision) throw new ApiError(409, "Project draft changed. Reload before generating.");
    const activeForDraft = await tx.projectGenerationJob.findFirst({
    where: { projectDraftId: draftId, status: { in: ["QUEUED", "RUNNING", "NEEDS_REVIEW"] } }, select: { id: true },
    });
    if (activeForDraft) throw new ApiError(409, "This project already has a generation job. Review it or wait before starting another.");
    const activeForOrganization = await tx.projectGenerationJob.count({
      where: { status: { in: ["QUEUED", "RUNNING"] }, projectDraft: { assessmentVersion: { assessment: { organizationId: draft.assessmentVersion.assessment.organizationId } } } },
    });
    if (activeForOrganization >= 3) throw new ApiError(429, "This organization already has three active project generation jobs.");
    const job = await tx.projectGenerationJob.create({ data: {
      id: randomUUID(), projectDraftId: draftId, createdById: user.id, revision: draft.revision,
      prompt, provider: generator.provider, model: generator.model, promptVersion: PROJECT_GENERATION_PROMPT_VERSION,
    }, select: { id: true, status: true, progress: true } });
    await tx.auditLog.create({ data: {
      actorId: user.id, organizationId: draft.assessmentVersion.assessment.organizationId,
      action: "PROJECT_AI_GENERATION_QUEUED", entityType: "ProjectGenerationJob", entityId: job.id,
      details: { revision: draft.revision, provider: generator.provider, model: generator.model, promptVersion: PROJECT_GENERATION_PROMPT_VERSION },
    } });
    return job;
  }, { maxWait: 20000, timeout: 15000 });
}

export async function getProjectGenerationStatus(user: PublicUser, id: string) {
  assertCanGenerateAssessments(user);
  const job = await db.projectGenerationJob.findUnique({ where: { id }, select: {
    id: true, projectDraftId: true, createdById: true, status: true, progress: true, error: true, result: true, updatedAt: true,
  } });
  if (!job || job.createdById !== user.id) throw new ApiError(404, "Project generation job not found.");
  await getProjectDraft(user, job.projectDraftId);
  const result = job.status === "NEEDS_REVIEW" ? generatedProjectBundleSchema.safeParse(job.result) : undefined;
  return { id: job.id, status: job.status, progress: job.progress, error: job.error, updatedAt: job.updatedAt.toISOString(), ...(result?.success ? { result: result.data } : {}) };
}

export async function claimProjectGenerationJob(owner: string) {
  return db.$transaction(async tx => {
    await tx.projectGenerationJob.updateMany({
      where: { status: "RUNNING", attempts: { gte: 3 }, lockedAt: { lt: new Date(Date.now() - generationLeaseMs) } },
      data: { status: "FAILED", progress: 100, error: "The project generation worker stopped repeatedly. Check worker health before retrying.", lockedAt: null, lockedBy: null },
    });
    const rows = await tx.$queryRaw<{ id: string }[]>`
      UPDATE "ProjectGenerationJob"
      SET status='RUNNING', "lockedAt"=now(), "lockedBy"=${owner}, attempts=attempts+1, progress=10, "updatedAt"=now()
      WHERE id=(
        SELECT id FROM "ProjectGenerationJob"
        WHERE attempts<3 AND (status='QUEUED' OR (status='RUNNING' AND ("lockedAt" IS NULL OR "lockedAt"<now()-(${generationLeaseMs} * interval '1 millisecond'))))
        ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED
      ) RETURNING id`;
    return rows[0]?.id;
  });
}

async function eligibleJob(tx: Prisma.TransactionClient, id: string, owner: string) {
  const job = await tx.projectGenerationJob.findUnique({ where: { id }, include: jobInclude });
  if (!job || job.status !== "RUNNING" || job.lockedBy !== owner || !job.lockedAt || Date.now() - job.lockedAt.getTime() > generationLeaseMs) return undefined;
  const draft = job.projectDraft;
  const assessment = draft.assessmentVersion.assessment;
  const creator = await tx.user.findUnique({ where: { id: job.createdById }, select: { status: true, platformRole: true } });
  const membership = await tx.membership.findUnique({ where: { organizationId_userId: { organizationId: assessment.organizationId, userId: job.createdById } }, select: { revokedAt: true } });
  if (draft.state !== "DRAFT" || draft.assessmentVersion.state !== "DRAFT" || draft.revision !== job.revision
    || assessment.archivedAt || assessment.ownerId !== job.createdById || assessment.organization.status !== "ACTIVE"
    || creator?.status !== "ACTIVE" || creator.platformRole === "ADMIN" || !membership || membership.revokedAt) return undefined;
  return job;
}

async function completeProjectGenerationJob(id: string, owner: string, bundleInput: unknown) {
  const generated = generatedProjectBundleSchema.safeParse(bundleInput);
  if (!generated.success) throw new ApiError(502, "Generated project did not pass server validation. The current draft was not changed.");
  const bundle = generated.data;
  const parsed = replaceProjectFilesSchema.safeParse({ revision: 1, files: bundle.files });
  if (!parsed.success) throw new ApiError(502, "Generated project files did not pass server validation. The current draft was not changed.");
  const files = validateFiles(parsed.data.files);
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "ProjectGenerationJob" WHERE id=${id}::uuid FOR UPDATE`;
    const job = await eligibleJob(tx, id, owner);
    if (!job) throw new ApiError(409, "The project draft changed or is no longer eligible. Generated files were not saved.");
    const draft = await tx.projectDraft.findUnique({ where: { id: job.projectDraftId }, include: { assessmentVersion: { include: { assessment: true } } } });
    if (!draft || draft.revision !== job.revision) throw new ApiError(409, "The project draft changed. Generated output is kept for review but cannot overwrite it.");
    await tx.projectGenerationJob.update({ where: { id }, data: { status: "NEEDS_REVIEW", progress: 100, result: bundle as Prisma.InputJsonValue, error: null, lockedAt: null, lockedBy: null } });
    await tx.auditLog.create({ data: {
      actorId: job.createdById, organizationId: draft.assessmentVersion.assessment.organizationId,
      action: "PROJECT_AI_GENERATION_FINISHED", entityType: "ProjectDraft", entityId: draft.id,
      details: { jobId: id, revision: job.revision, fileCount: files.length },
    } });
  }, { maxWait: 20000, timeout: 30000 });
}

export async function processProjectGenerationJob(id: string, owner: string) {
  const leaseHeartbeat = setInterval(() => {
    void db.projectGenerationJob.updateMany({
      where: { id, status: "RUNNING", lockedBy: owner },
      data: { lockedAt: new Date() },
    }).catch(() => console.error("Project-generation lease refresh failed."));
  }, Math.max(5000, Math.floor(generationLeaseMs / 3)));
  try {
    const generator = getProjectGenerator();
    const job = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "ProjectGenerationJob" WHERE id=${id}::uuid FOR UPDATE`;
      const eligible = await eligibleJob(tx, id, owner);
      if (!eligible) throw new ApiError(409, "The project draft changed or is no longer eligible for generation.");
      if (eligible.provider !== generator.provider || eligible.model !== generator.model) throw new ApiError(409, "The AI provider or model changed after this project job was queued.");
      return { prompt: eligible.prompt, projectDraftId: eligible.projectDraftId };
    }, { maxWait: 20000, timeout: 15000 });
    const bundle = await generator.generate(job.prompt);
    await db.projectGenerationJob.updateMany({ where: { id, status: "RUNNING", lockedBy: owner }, data: { progress: 80 } });
    await completeProjectGenerationJob(id, owner, bundle);
  } catch (error) {
    const message = error instanceof ApiError ? error.message : "Project generation failed. No partial files were saved; check the AI worker and model configuration.";
    await db.projectGenerationJob.updateMany({
      where: { id, status: "RUNNING", lockedBy: owner },
      data: { status: "FAILED", progress: 100, error: message.slice(0, 1000), lockedAt: null, lockedBy: null },
    });
    console.error("Project generation job failed.", { errorName: error instanceof Error ? error.name : "UnknownError" });
  } finally {
    clearInterval(leaseHeartbeat);
  }
}

const reviewSchema = z.object({ action: z.enum(["ACCEPT", "DISCARD"]), revision: z.number().int().positive() }).strict();

export async function reviewProjectGeneration(user: PublicUser, id: string, input: unknown) {
  assertCanGenerateAssessments(user);
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, "Choose whether to accept or discard the generated project.");
  const outcome = await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "ProjectGenerationJob" WHERE id=${id}::uuid FOR UPDATE`;
    const job = await tx.projectGenerationJob.findUnique({ where: { id }, include: jobInclude });
    if (!job || job.createdById !== user.id) throw new ApiError(404, "Project generation job not found.");
    if (job.status !== "NEEDS_REVIEW") throw new ApiError(409, "This generation is not ready for review.");
    const draft = job.projectDraft;
    const assessment = draft.assessmentVersion.assessment;
    await assertScope(tx, user.id, assessment.organizationId, assessment.ownerId);
    if (draft.state !== "DRAFT" || draft.assessmentVersion.state !== "DRAFT" || (parsed.data.action === "ACCEPT" && (draft.revision !== parsed.data.revision || draft.revision !== job.revision))) {
      throw new ApiError(409, "The project draft changed after generation started. Reload it before reviewing this output.");
    }
    if (parsed.data.action === "DISCARD") {
      await tx.projectGenerationJob.update({ where: { id }, data: { status: "DISCARDED", result: Prisma.JsonNull, error: null } });
      await tx.auditLog.create({ data: { actorId: user.id, organizationId: assessment.organizationId, action: "PROJECT_AI_GENERATION_DISCARDED", entityType: "ProjectGenerationJob", entityId: id } });
      return { discarded: true as const };
    }
    const generated = generatedProjectBundleSchema.safeParse(job.result);
    if (!generated.success) throw new ApiError(409, "Generated output is unavailable or invalid. Discard it and generate again.");
    const bundle = generated.data;
    const files = validateFiles(bundle.files as ReplaceProjectFilesInput["files"]);
    const contentHash = contentDigest(files);
    const changed = await tx.projectDraft.updateMany({
      where: { id: draft.id, revision: parsed.data.revision, state: "DRAFT" },
      data: { revision: { increment: 1 }, contentHash, title: bundle.title, description: bundle.description,
        difficulty: bundle.difficulty, durationMinutes: bundle.durationMinutes, runtimeProfileId: bundle.runtimeProfileId,
        commands: bundle.commands },
    });
    if (changed.count !== 1) throw new ApiError(409, "The project draft changed. Generated output was not applied.");
    await tx.projectDraftFile.deleteMany({ where: { projectDraftId: draft.id } });
    await tx.projectDraftFile.createMany({ data: files.map(file => ({ ...file, projectDraftId: draft.id, encoding: "utf-8" })) });
    await bumpProjectAssessmentRevision(tx, draft.assessmentVersionId);
    await tx.projectGenerationJob.update({ where: { id }, data: { status: "ACCEPTED", result: Prisma.JsonNull, error: null } });
    await tx.auditLog.create({ data: { actorId: user.id, organizationId: assessment.organizationId, action: "PROJECT_AI_GENERATION_ACCEPTED", entityType: "ProjectDraft", entityId: draft.id, details: { jobId: id, revision: parsed.data.revision + 1, fileCount: files.length, contentHash } } });
    return { discarded: false as const, draftId: draft.id };
  }, { maxWait: 20000, timeout: 30000 });
  return outcome.discarded ? outcome : { discarded: false as const, draft: await getProjectDraft(user, outcome.draftId) };
}
