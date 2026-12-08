import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { PublicUser } from "@/lib/auth/contracts";
import type { CreateProjectDraftInput, ReplaceProjectFilesInput, UpdateProjectDraftInput } from "@/lib/project-assessments/contracts";
import { normalizeProjectPath } from "@/lib/project-assessments/path-policy";
import { parseProjectGrader } from "@/lib/project-assessments/grader-spec";
import { activeProjectRuntimeProfile, PROJECT_RUNTIME_PROFILES, requireProjectRuntimeProfile } from "@/lib/project-assessments/runtime-profiles";
import { assertCanGenerateAssessments, assertScope } from "@/lib/server/authoring";
import { db } from "@/lib/server/db";
import { ApiError } from "@/lib/server/http";

const include = {
  files: { orderBy: { path: "asc" as const } },
  assessmentVersion: { include: { assessment: true } },
  assessmentItem: true,
};

type Tx = Prisma.TransactionClient;
type DraftRecord = Prisma.ProjectDraftGetPayload<{ include: typeof include }>;

function commandDTO(value: Prisma.JsonValue | null) {
  const commands = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const text = (key: string, fallback: string | null) => typeof commands[key] === "string" ? commands[key] as string : fallback;
  return { install: text("install", null), build: text("build", null), run: text("run", "npm start")!, test: text("test", "npm test")! };
}

function dto(draft: DraftRecord) {
  return {
    id: draft.id,
    assessmentVersionId: draft.assessmentVersionId,
    revision: draft.revision,
    state: draft.state,
    title: draft.title,
    description: draft.description,
    difficulty: draft.difficulty,
    durationMinutes: draft.durationMinutes,
    runtimeProfileId: draft.runtimeProfileId,
    commands: commandDTO(draft.commands),
    previewEnabled: draft.previewEnabled,
    previewPort: draft.previewPort,
    contentHash: draft.contentHash,
    assessmentItem: draft.assessmentItem ? {
      id: draft.assessmentItem.id,
      position: draft.assessmentItem.position,
      marks: draft.assessmentItem.marks.toFixed(2),
    } : null,
    createdAt: draft.createdAt.toISOString(),
    updatedAt: draft.updatedAt.toISOString(),
    files: draft.files.map(file => ({
      path: file.path,
      role: file.role,
      content: file.content,
      sizeBytes: file.sizeBytes,
      sha256: file.sha256,
      editable: file.editable,
    })),
  };
}

async function scopedDraft(tx: Tx, user: PublicUser, id: string, write = false) {
  const draft = await tx.projectDraft.findUnique({ where: { id }, include });
  if (!draft || draft.assessmentVersion.assessment.archivedAt) {
    throw new ApiError(404, "Project draft not found.");
  }
  await assertScope(
    tx,
    user.id,
    draft.assessmentVersion.assessment.organizationId,
    draft.assessmentVersion.assessment.ownerId,
  );
  if (write && (draft.state !== "DRAFT" || draft.assessmentVersion.state !== "DRAFT")) {
    throw new ApiError(409, "Project drafts can only be edited while the assessment version is a draft.");
  }
  return draft;
}

async function lockDraftAndAssessment(tx: Tx, id: string) {
  const identity = await tx.projectDraft.findUnique({ where: { id }, select: { assessmentVersionId: true } });
  if (!identity) throw new ApiError(404, "Project draft not found.");
  await tx.$queryRaw`SELECT id FROM "AssessmentVersion" WHERE id=${identity.assessmentVersionId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "ProjectDraft" WHERE id=${id}::uuid FOR UPDATE`;
}

export function contentDigest(files: Array<{ path: string; role: string; content: string }>) {
  const canonical = [...files]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(file => [file.path, file.role, file.content]);
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export async function bumpProjectAssessmentRevision(tx: Tx, assessmentVersionId: string) {
  await tx.$queryRaw`SELECT id FROM "AssessmentVersion" WHERE id=${assessmentVersionId}::uuid FOR UPDATE`;
  const changed = await tx.assessmentVersion.updateMany({
    where: { id: assessmentVersionId, state: "DRAFT" },
    data: { revision: { increment: 1 } },
  });
  if (changed.count !== 1) throw new ApiError(409, "The assessment was published or changed. Reload before saving this project.");
  await tx.assessmentValidation.updateMany({
    where: { assessmentVersionId, state: { in: ["QUEUED", "RUNNING", "PASSED", "FAILED", "UNAVAILABLE"] } },
    data: { state: "STALE", leaseOwner: null, leaseUntil: null, finishedAt: new Date() },
  });
  return (await tx.assessmentVersion.findUniqueOrThrow({ where: { id: assessmentVersionId }, select: { revision: true } })).revision;
}

export function validateFiles(files: ReplaceProjectFilesInput["files"]) {
  const seen = new Set<string>();
  let totalBytes = 0;
  const normalized = files.map(file => {
    const path = normalizeProjectPath(file.path);
    if (seen.has(path)) throw new ApiError(400, "Project file paths must be unique.");
    seen.add(path);
    const sizeBytes = Buffer.byteLength(file.content, "utf8");
    totalBytes += sizeBytes;
    return {
      path,
      role: file.role,
      content: file.content,
      editable: file.editable,
      sizeBytes,
      sha256: createHash("sha256").update(file.content, "utf8").digest("hex"),
    };
  });
  if (totalBytes > 10 * 1024 * 1024) {
    throw new ApiError(400, "Project files exceed the 10 MiB draft limit.");
  }
  return normalized;
}

export async function createProjectDraft(
  user: PublicUser,
  assessmentVersionId: string,
  input: CreateProjectDraftInput,
) {
  assertCanGenerateAssessments(user);
  const profile = requireProjectRuntimeProfile(input.runtimeProfileId);
  return db.$transaction(async tx => {
    const version = await tx.assessmentVersion.findUnique({
      where: { id: assessmentVersionId },
      include: { assessment: true },
    });
    if (!version || version.assessment.archivedAt) {
      throw new ApiError(404, "Assessment draft not found.");
    }
    await assertScope(tx, user.id, version.assessment.organizationId, version.assessment.ownerId);
    await tx.$queryRaw`SELECT id FROM "AssessmentVersion" WHERE id=${assessmentVersionId}::uuid FOR UPDATE`;
    const currentVersion = await tx.assessmentVersion.findUnique({ where: { id: assessmentVersionId }, select: { state: true } });
    if (!currentVersion || currentVersion.state !== "DRAFT") {
      throw new ApiError(409, "Project questions can only be added to a draft assessment version.");
    }
    const draft = await tx.projectDraft.create({
      data: {
        assessmentVersionId,
        createdById: user.id,
        title: input.title,
        description: input.description,
        difficulty: input.difficulty,
        durationMinutes: input.durationMinutes,
        runtimeProfileId: profile.id,
        commands: input.commands,
        previewEnabled: input.previewEnabled,
        previewPort: input.previewPort,
        contentHash: contentDigest([]),
      },
      include,
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        organizationId: version.assessment.organizationId,
        action: "PROJECT_DRAFT_CREATED",
        entityType: "ProjectDraft",
        entityId: draft.id,
        details: { assessmentVersionId, runtimeProfileId: profile.id },
      },
    });
    return dto(draft);
  });
}

export async function getProjectDraft(user: PublicUser, id: string) {
  return db.$transaction(async tx => dto(await scopedDraft(tx, user, id)));
}

export async function getProjectDraftBriefContext(user: PublicUser, id: string) {
  return db.$transaction(async tx => {
    const draft = await tx.projectDraft.findUnique({
      where: { id },
      select: {
        revision: true,
        state: true,
        assessmentVersion: {
          select: {
            state: true,
            assessment: { select: { archivedAt: true, organizationId: true, ownerId: true } },
          },
        },
      },
    });
    if (!draft || draft.assessmentVersion.assessment.archivedAt) {
      throw new ApiError(404, "Project draft not found.");
    }
    await assertScope(
      tx,
      user.id,
      draft.assessmentVersion.assessment.organizationId,
      draft.assessmentVersion.assessment.ownerId,
    );
    if (draft.state !== "DRAFT" || draft.assessmentVersion.state !== "DRAFT") {
      throw new ApiError(409, "Project briefs can only be extracted for a draft assessment.");
    }
    return {
      revision: draft.revision,
      organizationId: draft.assessmentVersion.assessment.organizationId,
    };
  });
}

export async function listProjectDrafts(user: PublicUser, assessmentVersionId: string) {
  return db.$transaction(async tx => {
    const version = await tx.assessmentVersion.findUnique({
      where: { id: assessmentVersionId },
      include: { assessment: true },
    });
    if (!version || version.assessment.archivedAt) throw new ApiError(404, "Assessment draft not found.");
    await assertScope(tx, user.id, version.assessment.organizationId, version.assessment.ownerId);
    const drafts = await tx.projectDraft.findMany({
      where: { assessmentVersionId },
      select: {
        id: true, assessmentVersionId: true, revision: true, state: true, title: true,
        description: true, difficulty: true, durationMinutes: true, runtimeProfileId: true,
        contentHash: true, updatedAt: true, assessmentItem: { select: { id: true, position: true, marks: true } },
        _count: { select: { files: true } },
      },
      orderBy: { updatedAt: "desc" }, take: 100,
    });
    return { revision: version.revision, drafts: drafts.map(draft => ({
      id: draft.id, assessmentVersionId: draft.assessmentVersionId, revision: draft.revision,
      state: draft.state, title: draft.title, description: draft.description,
      difficulty: draft.difficulty, durationMinutes: draft.durationMinutes,
      runtimeProfileId: draft.runtimeProfileId, contentHash: draft.contentHash,
      assessmentItem: draft.assessmentItem ? { id: draft.assessmentItem.id, position: draft.assessmentItem.position, marks: draft.assessmentItem.marks.toFixed(2) } : null,
      updatedAt: draft.updatedAt.toISOString(), fileCount: draft._count.files,
    })) };
  });
}

export async function attachProjectToAssessment(user: PublicUser, projectDraftId: string, marks: string, expectedRevision: number) {
  assertCanGenerateAssessments(user);
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(marks) || Number(marks) <= 0) {
    throw new ApiError(400, "Project marks must be a positive amount with up to two decimal places.");
  }
  return db.$transaction(async tx => {
    const identity = await tx.projectDraft.findUnique({ where: { id: projectDraftId }, select: { assessmentVersionId: true } });
    if (!identity) throw new ApiError(404, "Project draft not found.");
    await tx.$queryRaw`SELECT id FROM "AssessmentVersion" WHERE id=${identity.assessmentVersionId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "ProjectDraft" WHERE id=${projectDraftId}::uuid FOR UPDATE`;
    const project = await tx.projectDraft.findUnique({
      where: { id: projectDraftId },
      include: { assessmentVersion: { include: { assessment: true } }, assessmentItem: true },
    });
    if (!project || project.assessmentVersion.assessment.archivedAt) throw new ApiError(404, "Project draft not found.");
    await assertScope(tx, user.id, project.assessmentVersion.assessment.organizationId, project.assessmentVersion.assessment.ownerId);
    if (project.assessmentVersion.state !== "DRAFT" || project.state !== "DRAFT") {
      throw new ApiError(409, "Only a draft project can be added to a draft assessment.");
    }
    const currentVersion = await tx.assessmentVersion.findUnique({ where: { id: project.assessmentVersionId }, select: { state: true } });
    if (!currentVersion || currentVersion.state !== "DRAFT") throw new ApiError(409, "Only a draft project can be added to a draft assessment.");
    const revision = await tx.assessmentVersion.findUniqueOrThrow({ where: { id: project.assessmentVersionId }, select: { revision: true } });
    if (revision.revision !== expectedRevision) throw new ApiError(409, "The assessment changed in another request. Reload before updating project marks.");
    const current = await tx.projectAssessmentItem.findUnique({ where: { projectDraftId } });
    if (current) {
      await tx.projectAssessmentItem.update({ where: { id: current.id }, data: { marks } });
      const nextRevision = await bumpProjectAssessmentRevision(tx, project.assessmentVersionId);
      await tx.auditLog.create({ data: { actorId: user.id, organizationId: project.assessmentVersion.assessment.organizationId, action: "PROJECT_ASSESSMENT_ITEM_UPDATED", entityType: "ProjectAssessmentItem", entityId: current.id, details: { marks, position: current.position } } });
      return { id: current.id, position: current.position, marks, revision: nextRevision };
    }
    const [questionItems, projectItems] = await Promise.all([
      tx.assessmentItem.findMany({ where: { assessmentVersionId: project.assessmentVersionId }, select: { position: true } }),
      tx.projectAssessmentItem.findMany({ where: { assessmentVersionId: project.assessmentVersionId }, select: { position: true } }),
    ]);
    if (questionItems.length + projectItems.length >= 20) throw new ApiError(400, "This assessment supports up to 20 total questions and project tasks.");
    const position = Math.max(0, ...questionItems.map(item => item.position), ...projectItems.map(item => item.position)) + 1;
    const item = await tx.projectAssessmentItem.create({ data: { assessmentVersionId: project.assessmentVersionId, projectDraftId, position, marks } });
    const nextRevision = await bumpProjectAssessmentRevision(tx, project.assessmentVersionId);
    await tx.auditLog.create({
      data: { actorId: user.id, organizationId: project.assessmentVersion.assessment.organizationId, action: "PROJECT_ADDED_TO_ASSESSMENT", entityType: "ProjectAssessmentItem", entityId: item.id, details: { assessmentVersionId: project.assessmentVersionId, projectDraftId, position, marks } },
    });
    return { id: item.id, position, marks, revision: nextRevision };
  }, { timeout: 15000, maxWait: 10000 });
}

export async function getProjectPreview(user: PublicUser, id: string, revision: number, contentHash: string) {
  const draft = await getProjectDraft(user, id);
  if (draft.revision !== revision || draft.contentHash !== contentHash) {
    throw new ApiError(409, "Project draft changed. Reload the saved revision before previewing.");
  }
  return {
    revision: draft.revision,
    contentHash: draft.contentHash,
    title: draft.title,
    description: draft.description,
    files: draft.files.filter(file => file.role === "CANDIDATE" || file.role === "VISIBLE_TEST"),
  };
}

export async function validateProjectDraft(user: PublicUser, id: string, revision: number, contentHash: string) {
  const draft = await getProjectDraft(user, id);
  if (draft.revision !== revision || draft.contentHash !== contentHash) {
    throw new ApiError(409, "Project draft changed. Save and reload before validating.");
  }
  const errors: string[] = [];
  const warnings: string[] = [];
  const candidates = draft.files.filter(file => file.role === "CANDIDATE");
  const visibleTests = draft.files.filter(file => file.role === "VISIBLE_TEST");
  const privateGrader = draft.files.filter(file => file.role === "PRIVATE_GRADER");
  const reference = draft.files.filter(file => file.role === "REFERENCE");
  if (!candidates.some(file => file.content.trim())) errors.push("Add non-empty candidate project starter files.");
  if (!candidates.some(file => file.editable)) errors.push("Mark at least one candidate source file as editable.");
  if (!draft.files.some(file => file.path.toLowerCase() === "readme.md" && file.role === "CANDIDATE" && file.content.trim())) errors.push("Add a non-empty candidate-visible README with the task instructions.");
  if (!visibleTests.some(file => file.content.trim())) errors.push("Add at least one non-empty visible test file.");
  if (!privateGrader.some(file => file.content.trim())) errors.push("Add at least one non-empty private grader test file.");
  else {
    const graders = privateGrader.filter(file => file.content.trim()).map(file => parseProjectGrader(file.content, draft.runtimeProfileId));
    if (graders.some(grader => !grader)) {
      errors.push("Private grader files must use the supported JSON test format for this runtime profile; author-written test code is not executed.");
    } else if (graders.reduce((sum, grader) => sum + (grader?.cases.length ?? 0), 0) > 100) errors.push("A project can contain at most 100 hidden test cases.");
  }
  if (!reference.some(file => file.content.trim())) errors.push("Add a non-empty reference solution for evaluator verification.");
  if (draft.commands.run.trim() === draft.commands.test.trim()) warnings.push("Run and test commands are identical; verify this is intentional.");
  const profile = activeProjectRuntimeProfile(draft.runtimeProfileId);
  if (!profile || profile.status !== "ENABLED" || !profile.imageDigest) warnings.push("Runtime execution is not enabled for this profile. This revision is authoring-only until an isolated, pinned runtime is configured.");
  return { revision: draft.revision, contentHash: draft.contentHash, valid: errors.length === 0, errors, warnings };
}

export async function updateProjectDraft(
  user: PublicUser,
  id: string,
  input: UpdateProjectDraftInput,
) {
  if (input.runtimeProfileId) requireProjectRuntimeProfile(input.runtimeProfileId);
  return db.$transaction(async tx => {
    await lockDraftAndAssessment(tx, id);
    const current = await scopedDraft(tx, user, id, true);
    if (current.revision !== input.revision) {
      throw new ApiError(409, "Project draft changed in another request. Reload before saving.");
    }
    const { revision, ...fields } = input;
    const nextPreviewEnabled = fields.previewEnabled ?? current.previewEnabled;
    const nextPreviewPort = Object.prototype.hasOwnProperty.call(fields, "previewPort") ? fields.previewPort : current.previewPort;
    if (nextPreviewEnabled !== (nextPreviewPort !== null)) {
      throw new ApiError(400, "Set a preview port only when preview is enabled.");
    }
    const update = await tx.projectDraft.updateMany({
      where: { id, revision, state: "DRAFT" },
      data: { ...fields, revision: { increment: 1 }, contentHash: contentDigest(current.files) },
    });
    if (update.count !== 1) {
      throw new ApiError(409, "Project draft changed in another request. Reload before saving.");
    }
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        organizationId: current.assessmentVersion.assessment.organizationId,
        action: "PROJECT_DRAFT_UPDATED",
        entityType: "ProjectDraft",
        entityId: id,
        details: { revision: revision + 1, fields: Object.keys(fields).sort() },
      },
    });
    await bumpProjectAssessmentRevision(tx, current.assessmentVersionId);
    return dto(await scopedDraft(tx, user, id));
  });
}

export async function replaceProjectDraftFiles(
  user: PublicUser,
  id: string,
  input: ReplaceProjectFilesInput,
  metadata?: { title: string; description: string; difficulty: "EASY" | "INTERMEDIATE" | "HARD"; durationMinutes: number; runtimeProfileId: string; commands: { install: string | null; build: string | null; run: string; test: string } },
) {
  if (metadata) requireProjectRuntimeProfile(metadata.runtimeProfileId);
  const files = validateFiles(input.files);
  const contentHash = contentDigest(files);
  return db.$transaction(async tx => {
    await lockDraftAndAssessment(tx, id);
    const current = await scopedDraft(tx, user, id, true);
    if (current.revision !== input.revision) {
      throw new ApiError(409, "Project draft changed in another request. Reload before saving.");
    }
    const update = await tx.projectDraft.updateMany({
      where: { id, revision: input.revision, state: "DRAFT" },
      data: { revision: { increment: 1 }, contentHash, ...(metadata ?? {}) },
    });
    if (update.count !== 1) {
      throw new ApiError(409, "Project draft changed in another request. Reload before saving.");
    }
    await tx.projectDraftFile.deleteMany({ where: { projectDraftId: id } });
    if (files.length) {
      await tx.projectDraftFile.createMany({
        data: files.map(file => ({ ...file, projectDraftId: id, encoding: "utf-8" })),
      });
    }
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        organizationId: current.assessmentVersion.assessment.organizationId,
        action: "PROJECT_DRAFT_FILES_REPLACED",
        entityType: "ProjectDraft",
        entityId: id,
        details: { revision: input.revision + 1, fileCount: files.length, contentHash, ...(metadata ? { templateApplied: true, runtimeProfileId: metadata.runtimeProfileId } : {}) },
      },
    });
    await bumpProjectAssessmentRevision(tx, current.assessmentVersionId);
    return dto(await scopedDraft(tx, user, id));
  }, { maxWait: 20000, timeout: 15000 });
}


