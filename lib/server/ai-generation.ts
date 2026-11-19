import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { sanitizeBriefText } from "../ai/contracts";
import { getAssessmentGenerator } from "../ai/provider";
import { ASSESSMENT_PROMPT_VERSION } from "../ai/prompts/assessment-v1";
import { generationRetryAvailable, generationLeaseMs } from "../ai/generation-retry";
import { assertEditable } from "../authoring/contracts";
import type { PublicUser } from "../auth/contracts";
import { db } from "./db";
import { ApiError } from "./http";
import {
  assertCanGenerateAssessments,
  authoringDTO,
  childFields,
  loadAuthoringVersion,
  persistSettings,
  questionFields,
} from "./authoring";

const briefSchema = z.object({ text: z.string().min(1).max(16000) }).strict();
function assertRevision(state: string, revision: number, expected: number) {
  try {
    assertEditable(state, revision, expected);
  } catch (error) {
    throw new ApiError(409, error instanceof Error ? error.message : "Draft changed. Reload before generating.");
  }
}

export async function enqueueAssessmentGeneration(
  user: PublicUser,
  input: { assessmentVersionId: string; revision: number; text: string },
) {
  assertCanGenerateAssessments(user);
  const text = sanitizeBriefText(input.text);
  if (!text) throw new ApiError(400, "The recruiter brief is empty after removing unsupported control characters.");
  const generator = getAssessmentGenerator();
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "AssessmentVersion" WHERE id=${input.assessmentVersionId}::uuid FOR UPDATE`;
    const version = await loadAuthoringVersion(tx, user, input.assessmentVersionId);
    assertRevision(version.state, version.revision, input.revision);
    if (version.items.length) {
      throw new ApiError(409, "Generate only into an empty draft. Remove its saved questions or choose another draft.");
    }
    const functionCodingColumns = await tx.$queryRaw<{ column_name: string }[]>`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'QuestionLanguage'
        AND column_name IN ('executionMode', 'testHarnessCode')`;
    if (functionCodingColumns.length !== 2) {
      throw new ApiError(503, "The database is missing function-only coding support. A maintainer must apply migration 20261103000200_function_based_coding before generating coding assessments.");
    }
    const existing = await tx.aiGenerationJob.findFirst({
      where: {
        assessmentVersionId: version.id,
        status: { in: ["QUEUED", "RUNNING", "NEEDS_REVIEW"] },
      },
      select: { id: true },
    });
    if (existing) throw new ApiError(409, "This draft already has a generation job. Review or wait for it before starting another.");
    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${version.assessment.organizationId}::uuid FOR UPDATE`;
    const activeOrganizationJobs = await tx.aiGenerationJob.count({
      where: { organizationId: version.assessment.organizationId, status: { in: ["QUEUED", "RUNNING"] } },
    });
    if (activeOrganizationJobs >= 3) {
      throw new ApiError(429, "This organization already has three active AI generation jobs. Wait for one to finish.");
    }

    const job = await tx.aiGenerationJob.create({
      data: {
        id: randomUUID(),
        organizationId: version.assessment.organizationId,
        assessmentVersionId: version.id,
        createdById: user.id,
        revision: version.revision,
        brief: { text },
        provider: generator.provider,
        model: generator.model,
        promptVersion: ASSESSMENT_PROMPT_VERSION,
      },
      select: { id: true, status: true, progress: true },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        organizationId: version.assessment.organizationId,
        action: "AI_ASSESSMENT_GENERATION_QUEUED",
        entityType: "AiGenerationJob",
        entityId: job.id,
        details: { provider: generator.provider, model: generator.model, promptVersion: ASSESSMENT_PROMPT_VERSION },
      },
    });
    return job;
  }, { maxWait: 20000, timeout: 15000 });
}

export async function getAssessmentGenerationStatus(user: PublicUser, id: string) {
  assertCanGenerateAssessments(user);
  const job = await db.aiGenerationJob.findUnique({
    where: { id },
    select: {
      id: true,
      assessmentVersionId: true,
      createdById: true,
      status: true,
      progress: true,
      error: true,
      updatedAt: true,
      lockedAt: true,
    },
  });
  if (!job || job.createdById !== user.id) throw new ApiError(404, "Generation job not found.");
  await db.$transaction(async (tx) => {
    await loadAuthoringVersion(tx, user, job.assessmentVersionId);
  });
  const draft = job.status === "NEEDS_REVIEW" || job.status === "COMPLETED"
    ? await db.$transaction(async (tx) => authoringDTO(await loadAuthoringVersion(tx, user, job.assessmentVersionId)))
    : undefined;
  return {
    id: job.id,
    status: job.status,
    progress: job.progress,
    error: job.error,
    updatedAt: job.updatedAt.toISOString(),
    retryAvailable: generationRetryAvailable(job.status, job.lockedAt),
    ...(draft ? { draft } : {}),
  };
}

export async function retryStaleAssessmentGenerationJob(user: PublicUser, id: string) {
  assertCanGenerateAssessments(user);
  return db.$transaction(async (tx) => {
    const initial = await tx.aiGenerationJob.findUnique({
      where: { id },
      select: { assessmentVersionId: true, createdById: true },
    });
    if (!initial || initial.createdById !== user.id) throw new ApiError(404, "Generation job not found.");

    await tx.$queryRaw`SELECT id FROM "AssessmentVersion" WHERE id=${initial.assessmentVersionId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "AiGenerationJob" WHERE id=${id}::uuid FOR UPDATE`;
    const job = await tx.aiGenerationJob.findUnique({
      where: { id },
      select: {
        id: true,
        assessmentVersionId: true,
        organizationId: true,
        createdById: true,
        status: true,
        revision: true,
        brief: true,
        lockedAt: true,
        lockedBy: true,
      },
    });
    if (!job || job.createdById !== user.id) throw new ApiError(404, "Generation job not found.");
    if (!generationRetryAvailable(job.status, job.lockedAt)) {
      throw new ApiError(409, "Generation is still active. You can restart it after its worker lease expires.");
    }

    const version = await loadAuthoringVersion(tx, user, job.assessmentVersionId);
    assertRevision(version.state, version.revision, job.revision);
    if (version.items.length) {
      throw new ApiError(409, "The draft is no longer empty. The old generation cannot be restarted.");
    }
    if (!briefSchema.safeParse(job.brief).success) {
      throw new ApiError(409, "The saved brief is unavailable. Enter it again to start a new generation.");
    }

    const updated = await tx.aiGenerationJob.updateMany({
      where: { id, status: "RUNNING", lockedAt: job.lockedAt, lockedBy: job.lockedBy },
      data: {
        status: "QUEUED",
        progress: 0,
        attempts: 0,
        lockedAt: null,
        lockedBy: null,
        error: null,
      },
    });
    if (updated.count !== 1) throw new ApiError(409, "The generation job changed. Refresh the page and try again.");

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        organizationId: job.organizationId,
        action: "AI_ASSESSMENT_GENERATION_RESTARTED",
        entityType: "AiGenerationJob",
        entityId: id,
        details: { revision: job.revision },
      },
    });
    return { id, status: "QUEUED" as const, progress: 0, retryAvailable: false };
  }, { maxWait: 20000, timeout: 15000 });
}

export async function markAssessmentGenerationReviewed(user: PublicUser, id: string, revision: number) {
  assertCanGenerateAssessments(user);
  return db.$transaction(async (tx) => {
    const job = await tx.aiGenerationJob.findUnique({
      where: { id },
      select: { id: true, assessmentVersionId: true, organizationId: true, status: true },
    });
    if (!job) throw new ApiError(404, "Generation job not found.");
    await tx.$queryRaw`SELECT id FROM "AssessmentVersion" WHERE id=${job.assessmentVersionId}::uuid FOR UPDATE`;
    const version = await loadAuthoringVersion(tx, user, job.assessmentVersionId);
    assertRevision(version.state, version.revision, revision);
    if (job.status !== "NEEDS_REVIEW") throw new ApiError(409, "This generation job is not awaiting review.");

    const now = new Date();
    await tx.aiGeneratedItem.updateMany({
      where: { jobId: id, status: { in: ["PENDING", "NEEDS_REVIEW"] } },
      data: { status: "VERIFIED", reviewedAt: now, reviewedById: user.id },
    });
    await tx.aiGenerationJob.update({
      where: { id },
      data: { status: "COMPLETED", progress: 100, brief: Prisma.JsonNull, lockedAt: null, lockedBy: null },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        organizationId: job.organizationId,
        action: "AI_ASSESSMENT_GENERATION_REVIEWED",
        entityType: "AiGenerationJob",
        entityId: id,
        details: { revision },
      },
    });
    return authoringDTO(await loadAuthoringVersion(tx, user, job.assessmentVersionId));
  }, { maxWait: 20000, timeout: 15000 });
}

async function workerEligibility(tx: Prisma.TransactionClient, id: string, owner: string) {
  const job = await tx.aiGenerationJob.findUnique({
    where: { id },
    include: {
      assessmentVersion: {
        include: {
          assessment: { include: { organization: true } },
          items: { select: { id: true } },
        },
      },
    },
  });
  if (!job || job.status !== "RUNNING" || job.lockedBy !== owner || !job.lockedAt
    || Date.now() - job.lockedAt.getTime() > generationLeaseMs) return { valid: false as const };

  const [creator, membership] = await Promise.all([
    tx.user.findUnique({ where: { id: job.createdById }, select: { status: true, platformRole: true } }),
    tx.membership.findUnique({
      where: { organizationId_userId: { organizationId: job.organizationId, userId: job.createdById } },
      select: { revokedAt: true },
    }),
  ]);
  const version = job.assessmentVersion;
  const eligible = version.state === "DRAFT"
    && version.revision === job.revision
    && version.items.length === 0
    && !version.assessment.archivedAt
    && version.assessment.organization.status === "ACTIVE"
    && creator?.status === "ACTIVE"
    && creator.platformRole !== "ADMIN"
    && version.assessment.ownerId === job.createdById
    && membership !== null
    && membership.revokedAt === null;
  return { valid: eligible, job };
}

export async function claimAssessmentGenerationJob(owner: string) {
  return db.$transaction(async (tx) => {
    await tx.aiGenerationJob.updateMany({
      where: { status: "RUNNING", attempts: { gte: 3 }, lockedAt: { lt: new Date(Date.now() - generationLeaseMs) } },
      data: {
        status: "FAILED",
        progress: 100,
        error: "The AI worker stopped repeatedly. Check worker health before starting a new generation.",
        brief: Prisma.JsonNull,
        lockedAt: null,
        lockedBy: null,
      },
    });
    const rows = await tx.$queryRaw<{ id: string }[]>`
      UPDATE "AiGenerationJob"
      SET status='RUNNING', "lockedAt"=now(), "lockedBy"=${owner}, attempts=attempts+1, progress=10, "updatedAt"=now()
      WHERE id=(
        SELECT id FROM "AiGenerationJob"
        WHERE attempts<3 AND (status='QUEUED' OR (status='RUNNING' AND ("lockedAt" IS NULL OR "lockedAt"<now()-(${generationLeaseMs} * interval '1 millisecond'))))
        ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      RETURNING id`;
    return rows[0]?.id;
  });
}

async function failJob(id: string, owner: string, message: string) {
  await db.aiGenerationJob.updateMany({
    where: { id, status: "RUNNING", lockedBy: owner },
    data: { status: "FAILED", progress: 100, error: message, brief: Prisma.JsonNull, lockedAt: null, lockedBy: null },
  });
}

export async function processAssessmentGenerationJob(id: string, owner: string) {
  try {
    const generator = getAssessmentGenerator();
    const brief = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "assessmentVersionId" FROM "AiGenerationJob" WHERE id=${id}::uuid FOR UPDATE`;
      const eligibility = await workerEligibility(tx, id, owner);
      if (!eligibility.valid || !eligibility.job) throw new ApiError(409, "The draft changed or is no longer eligible for generation.");
      if (eligibility.job.provider !== generator.provider || eligibility.job.model !== generator.model) {
        throw new ApiError(409, "The generation provider or model changed after this job was queued.");
      }
      const parsed = briefSchema.safeParse(eligibility.job.brief);
      if (!parsed.success) throw new ApiError(400, "The queued brief could not be read.");
      return parsed.data.text;
    }, { maxWait: 20000, timeout: 15000 });

    const assessment = await generator.generate(brief);
    await db.aiGenerationJob.updateMany({
      where: { id, status: "RUNNING", lockedBy: owner },
      data: { progress: 80 },
    });
    await db.$transaction(async (tx) => {
      const initial = await tx.aiGenerationJob.findUnique({ where: { id }, select: { assessmentVersionId: true } });
      if (!initial) throw new ApiError(404, "Generation job not found.");
      await tx.$queryRaw`SELECT id FROM "AssessmentVersion" WHERE id=${initial.assessmentVersionId}::uuid FOR UPDATE`;
      const eligibility = await workerEligibility(tx, id, owner);
      if (!eligibility.valid || !eligibility.job) throw new ApiError(409, "The draft changed while generation was running. No generated content was saved.");
      const { job } = eligibility;
      const changed = await tx.assessmentVersion.updateMany({
        where: { id: job.assessmentVersionId, state: "DRAFT", revision: job.revision },
        data: { revision: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ApiError(409, "The draft changed while generation was running. No generated content was saved.");

      await persistSettings(tx, job.assessmentVersionId, assessment.settings);
      for (const [slotIndex, question] of assessment.questions.entries()) {
        const children = childFields(question);
        const createdQuestion = await tx.question.create({
          data: { organizationId: job.organizationId, ownerId: job.createdById },
        });
        const questionVersion = await tx.questionVersion.create({
          data: {
            questionId: createdQuestion.id,
            ...questionFields(question),
            origin: "AI",
            aiMeta: {
              generationJobId: id,
              provider: job.provider,
              model: job.model,
              promptVersion: job.promptVersion,
            },
            options: { create: children.options },
            tests: { create: children.tests },
            languages: { create: children.languages },
          },
        });
        await tx.assessmentItem.create({
          data: {
            assessmentVersionId: job.assessmentVersionId,
            questionVersionId: questionVersion.id,
            position: slotIndex + 1,
            marks: question.marks,
            negativePenalty: question.negativePenalty,
          },
        });
        await tx.aiGeneratedItem.create({
          data: {
            jobId: id,
            slotIndex,
            type: question.kind,
            status: "NEEDS_REVIEW",
            questionVersionId: questionVersion.id,
            originalJson: question as Prisma.InputJsonValue,
          },
        });
      }
      await tx.assessmentValidation.updateMany({
        where: { assessmentVersionId: job.assessmentVersionId, state: { in: ["QUEUED", "RUNNING", "PASSED", "FAILED", "UNAVAILABLE"] } },
        data: { state: "STALE", leaseOwner: null, leaseUntil: null, finishedAt: new Date() },
      });
      await tx.assessment.update({ where: { id: job.assessmentVersion.assessmentId }, data: { updatedAt: new Date() } });
      await tx.aiGenerationJob.update({
        where: { id, status: "RUNNING", lockedBy: owner },
        data: { status: "NEEDS_REVIEW", progress: 100, brief: Prisma.JsonNull, lockedAt: null, lockedBy: null, error: null },
      });
      await tx.auditLog.create({
        data: {
          actorId: job.createdById,
          organizationId: job.organizationId,
          action: "AI_ASSESSMENT_GENERATION_FINISHED",
          entityType: "AiGenerationJob",
          entityId: id,
          details: { questionCount: assessment.questions.length, revision: job.revision + 1 },
        },
      });
    }, { maxWait: 20000, timeout: 30000 });
  } catch (error) {
    const code = error instanceof Prisma.PrismaClientKnownRequestError
      ? error.code
      : typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
        ? error.code
        : undefined;
    const message = error instanceof ApiError
      ? error.message
      : code === "P2022"
        ? "The database is missing a required column. A maintainer must apply migration 20261103000200_function_based_coding before saving coding assessments."
        : error instanceof Prisma.PrismaClientKnownRequestError
        ? "The database could not save the generated assessment. No partial content was saved; check database connectivity before retrying."
        : "The AI generation worker failed unexpectedly. No partial content was saved; check the worker before retrying.";
    console.error("AI assessment generation failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      ...(code ? { code } : {}),
    });
    await failJob(id, owner, message);
  }
}
