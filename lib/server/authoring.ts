import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { ApiError } from "./http";
import { assertEditable, canGenerateAssessments, type QuestionInput, type SettingsInput } from "../authoring/contracts";
import { generationRetryAvailable } from "../ai/generation-retry";
import { canAddQuestion, candidatePreview, type DraftDTO } from "../authoring/types";
import type { PublicUser } from "../auth/contracts";
export const detailInclude = {
  assessment: { include: { organization: true } },
  topicWeights: true,
  aiGenerationJobs: {
    where: { status: { in: ["QUEUED", "RUNNING", "NEEDS_REVIEW", "FAILED", "COMPLETED"] as const } },
    select: { id: true, status: true, progress: true, lockedAt: true, error: true },
    orderBy: { createdAt: "desc" as const }, take: 1,
  },
  items: {
    orderBy: { position: "asc" as const },
    include: { questionVersion: { include: {
      options: { orderBy: { position: "asc" as const } },
      tests: { orderBy: { position: "asc" as const } },
      languages: true,
    } } },
  },
  projectItems: {
    orderBy: { position: "asc" as const },
    include: { projectDraft: { include: { files: { orderBy: { path: "asc" as const } } } } },
  },
} satisfies Prisma.AssessmentVersionInclude;
type Detail = Prisma.AssessmentVersionGetPayload<{ include: typeof detailInclude }>;
export function assertCanGenerateAssessments(user: PublicUser) {
  if (!canGenerateAssessments(user)) throw new ApiError(403, "Only recruiters can create or publish assessments.");
}
export async function assertScope(tx: Prisma.TransactionClient, userId: string, organizationId: string, ownerId?: string) {
  const [user, organization] = await Promise.all([
    tx.user.findUnique({ where: { id: userId }, select: { status: true, platformRole: true } }),
    tx.organization.findUnique({ where: { id: organizationId }, select: { status: true } }),
  ]);
  if (!user || user.status !== "ACTIVE" || !organization || organization.status !== "ACTIVE") throw new ApiError(404, "Assessment workspace not found.");
  if (user.platformRole === "ADMIN") return;
  if (ownerId && ownerId !== userId) throw new ApiError(404, "Assessment workspace not found.");
  const membership = await tx.membership.findUnique({ where: { organizationId_userId: { organizationId, userId } }, select: { revokedAt: true } });
  if (!membership || membership.revokedAt) throw new ApiError(404, "Assessment workspace not found.");
}
export async function loadAuthoringVersion(tx: Prisma.TransactionClient, user: PublicUser, id: string) {
  const version = await tx.assessmentVersion.findUnique({ where: { id }, include: detailInclude });
  if (!version || version.assessment.archivedAt) throw new ApiError(404, "Assessment workspace not found.");
  await assertScope(tx, user.id, version.assessment.organizationId, version.assessment.ownerId);
  return version;
}
export function authoringDTO(version: Detail): DraftDTO {
  const activeGenerationJob = version.aiGenerationJobs[0];
  return { id: version.id, assessmentId: version.assessmentId, organizationId: version.assessment.organizationId,
    organizationName: version.assessment.organization.name, ownerId: version.assessment.ownerId, version: version.version,
    revision: version.revision, state: version.state, updatedAt: version.updatedAt.toISOString(),
    aiReviewJobId: version.aiGenerationJobs.find(job => job.status === "NEEDS_REVIEW")?.id ?? null,
    aiGenerationJob: activeGenerationJob?.status === "QUEUED" || activeGenerationJob?.status === "RUNNING" || activeGenerationJob?.status === "FAILED"
      ? { id: activeGenerationJob.id, status: activeGenerationJob.status, progress: activeGenerationJob.progress,
        retryAvailable: generationRetryAvailable(activeGenerationJob.status, activeGenerationJob.lockedAt), error: activeGenerationJob.error }
      : null,
    settings: { title: version.title, jobTitle: version.jobTitle, jobDescription: version.jobDescription, skills: version.skills,
      experienceLevel: version.experienceLevel, difficulty: version.difficulty, durationMinutes: version.durationMinutes,
      opensAt: version.opensAt?.toISOString() ?? null, closesAt: version.closesAt?.toISOString() ?? null,
      targetMarks: version.targetMarks.toFixed(2), desiredMcqCount: version.desiredMcqCount, desiredCodingCount: version.desiredCodingCount,
      supportedLanguages: version.supportedLanguages, attemptLimit: 1, negativeMarking: version.negativeMarking,
      resultVisibility: version.resultVisibility as SettingsInput["resultVisibility"],
      proctorMode: version.proctorMode,
      topicWeights: version.topicWeights.map(t => ({ topic: t.topic, percent: t.percent })) },
    totalMarks: [...version.items.map(item => item.marks), ...version.projectItems.map(item => item.marks)].reduce((sum, marks) => sum.plus(marks), new Prisma.Decimal(0)).toFixed(2),
    items: version.items.map(item => {
      const q = item.questionVersion;
      const common = { title: q.title, statement: q.statement, topic: q.topic, difficulty: q.difficulty, marks: item.marks.toFixed(2), negativePenalty: item.negativePenalty.toFixed(2) };
      const question: QuestionInput = q.kind === "MCQ" ? { ...common, kind: "MCQ", explanation: q.explanation ?? "", options: q.options.map(o => ({ text: o.text, isCorrect: o.isCorrect })) }
        : { ...common, kind: "CODING", negativePenalty: "0", inputFormat: q.inputFormat ?? "", outputFormat: q.outputFormat ?? "", constraints: q.constraints ?? "",
          cpuTimeMs: q.cpuTimeMs ?? 2000, wallTimeMs: q.wallTimeMs ?? 5000, memoryKb: q.memoryKb ?? 128000,
          languages: q.languages.map(l => ({ language: l.language, executionMode: l.executionMode, starterCode: l.starterCode, testHarnessCode: l.testHarnessCode, referenceSolution: l.referenceSolution })),
          tests: q.tests.map(t => ({ visibility: t.visibility, input: t.input, expectedOutput: t.expectedOutput, explanation: t.explanation ?? "", weight: t.weight })) };
      return { id: item.id, position: item.position, question };
    }),
    projectItems: version.projectItems.map(item => ({ id: item.id, position: item.position, marks: item.marks.toFixed(2), project: {
      id: item.projectDraft.id, title: item.projectDraft.title, statement: item.projectDraft.description,
      difficulty: item.projectDraft.difficulty, durationMinutes: item.projectDraft.durationMinutes,
      revision: item.projectDraft.revision, contentHash: item.projectDraft.contentHash,
      runtimeProfileId: item.projectDraft.runtimeProfileId,
      files: item.projectDraft.files.map(file => ({ path: file.path, role: file.role, content: file.content, editable: file.editable })),
    } })) };
}
export async function authoringOrganizations(user: PublicUser) {
  return db.organization.findMany({ where: { status: "ACTIVE", ...(user.platformRole === "ADMIN" ? {} : { memberships: { some: { userId: user.id, revokedAt: null } } }) }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 100 });
}
export async function listAssessments(user: PublicUser) {
  return db.assessment.findMany({ where: { archivedAt: null, organization: { status: "ACTIVE" }, ...(user.platformRole === "ADMIN" ? {} : { ownerId: user.id, organizationId: { in: user.memberships.map(m => m.organizationId) } }) },
    select: { id: true, organization: { select: { id: true, name: true } }, versions: { orderBy: { version: "desc" }, take: 10, select: { id: true, title: true, jobTitle: true, state: true, version: true, durationMinutes: true, targetMarks: true, publishedAt: true, updatedAt: true, _count: { select: { items: true, invitations: true, attempts: true } } } } }, orderBy: { updatedAt: "desc" }, take: 100 });
}

export async function getAssessmentOverview(user: PublicUser, assessmentId: string) {
  return db.assessment.findFirst({
    where: {
      id: assessmentId,
      archivedAt: null,
      organization: { status: "ACTIVE" },
      ...(user.platformRole === "ADMIN"
        ? {}
        : {
            ownerId: user.id,
            organizationId: { in: user.memberships.map(m => m.organizationId) },
          }),
    },
    select: {
      id: true,
      organization: { select: { id: true, name: true } },
      versions: {
        orderBy: { version: "desc" },
        take: 10,
        select: {
          id: true,
          title: true,
          jobTitle: true,
          state: true,
          version: true,
          durationMinutes: true,
          targetMarks: true,
          publishedAt: true,
          updatedAt: true,
          _count: { select: { items: true, invitations: true, attempts: true } },
        },
      },
    },
  });
}
export async function archiveAssessment(user: PublicUser, id: string) {
  return db.$transaction(async tx => {
    const assessment = await tx.assessment.findUnique({
      where: { id },
      select: { id: true, organizationId: true, ownerId: true, archivedAt: true },
    });
    if (!assessment || assessment.archivedAt) throw new ApiError(404, "Assessment not found.");
    await assertScope(tx, user.id, assessment.organizationId, assessment.ownerId);
    const archivedAt = new Date();
    const archived = await tx.assessment.updateMany({
      where: { id, archivedAt: null },
      data: { archivedAt, updatedAt: archivedAt },
    });
    if (archived.count !== 1) throw new ApiError(404, "Assessment not found.");
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        organizationId: assessment.organizationId,
        action: "ASSESSMENT_ARCHIVED",
        entityType: "Assessment",
        entityId: assessment.id,
      },
    });
    return { archived: true };
  });
}
export async function createAssessment(user: PublicUser, input: { organizationId: string; title: string; jobTitle: string; jobDescription: string }) {
  assertCanGenerateAssessments(user);
  return db.$transaction(async tx => {
    await assertScope(tx, user.id, input.organizationId);
    const assessment = await tx.assessment.create({ data: { organizationId: input.organizationId, ownerId: user.id } });
    const version = await tx.assessmentVersion.create({ data: { assessmentId: assessment.id, title: input.title, jobTitle: input.jobTitle, jobDescription: input.jobDescription, skills: [], experienceLevel: "Not specified", supportedLanguages: ["python", "javascript"] } });
    await tx.auditLog.create({ data: { actorId: user.id, organizationId: input.organizationId, action: "ASSESSMENT_DRAFT_CREATED", entityType: "AssessmentVersion", entityId: version.id } });
    return { id: version.id, assessmentId: assessment.id, revision: version.revision };
  });
}
export async function getDraft(user: PublicUser, id: string) { return db.$transaction(async tx => authoringDTO(await loadAuthoringVersion(tx, user, id)), { maxWait: 20000, timeout: 15000 }); }
async function mutateDraft(user: PublicUser, id: string, revision: number, work: (tx: Prisma.TransactionClient, version: Detail) => Promise<void>) {
  return db.$transaction(async tx => {
    const version = await loadAuthoringVersion(tx, user, id);
    try { assertEditable(version.state, version.revision, revision); } catch (error) { throw new ApiError(409, (error as Error).message); }
    const claimed = await tx.assessmentVersion.updateMany({ where: { id, state: "DRAFT", revision }, data: { revision: { increment: 1 } } });
    if (claimed.count !== 1) throw new ApiError(409, "Draft changed in another request. Reload before saving.");
    await work(tx, version);
    await tx.assessmentValidation.updateMany({where:{assessmentVersionId:id,state:{in:["QUEUED","RUNNING","PASSED","FAILED","UNAVAILABLE"]}},data:{state:"STALE",leaseOwner:null,leaseUntil:null,finishedAt:new Date()}});
    await tx.assessment.update({ where: { id: version.assessmentId }, data: { updatedAt: new Date() } });
    await tx.auditLog.create({ data: { actorId: user.id, organizationId: version.assessment.organizationId, action: "ASSESSMENT_DRAFT_UPDATED", entityType: "AssessmentVersion", entityId: id, details: { revision: revision + 1 } } });
    return authoringDTO(await loadAuthoringVersion(tx, user, id));
  }, { timeout: 15000 });
}
export async function saveSettings(user: PublicUser, id: string, revision: number, input: SettingsInput) {
  return mutateDraft(user, id, revision, async tx => {
    await persistSettings(tx, id, input);
  });
}
export async function updatePublishedResultVisibility(
  user: PublicUser,
  id: string,
  resultVisibility: SettingsInput["resultVisibility"],
) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "AssessmentVersion" WHERE id=${id}::uuid FOR UPDATE`;
    const version = await loadAuthoringVersion(tx, user, id);
    if (version.state !== "PUBLISHED")
      throw new ApiError(409, "Only published assessments can change candidate result visibility.");
    if (resultVisibility === "AFTER_CLOSE" && !version.closesAt)
      throw new ApiError(400, "Set an assessment closing time before choosing after-close visibility.");
    if (version.resultVisibility === resultVisibility)
      return { resultVisibility };
    const updated = await tx.assessmentVersion.updateMany({
      where: { id, state: "PUBLISHED", resultVisibility: version.resultVisibility },
      data: { resultVisibility },
    });
    if (updated.count !== 1)
      throw new ApiError(409, "Assessment settings changed. Refresh and try again.");
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        organizationId: version.assessment.organizationId,
        action: "ASSESSMENT_RESULT_VISIBILITY_UPDATED",
        entityType: "AssessmentVersion",
        entityId: id,
        details: { from: version.resultVisibility, to: resultVisibility },
      },
    });
    return { resultVisibility };
  }, { maxWait: 10000, timeout: 15000 });
}
export async function persistSettings(tx: Prisma.TransactionClient, id: string, input: SettingsInput) {
  const { topicWeights, opensAt, closesAt, ...fields } = input;
  await tx.assessmentVersion.update({ where: { id }, data: { ...fields, opensAt: opensAt ? new Date(opensAt) : null, closesAt: closesAt ? new Date(closesAt) : null,
    topicWeights: { deleteMany: {}, create: topicWeights } } });
}
export function questionFields(q: QuestionInput) {
  return { kind: q.kind, title: q.title, statement: q.statement, topic: q.topic, difficulty: q.difficulty,
    explanation: q.kind === "MCQ" ? q.explanation : null, inputFormat: q.kind === "CODING" ? q.inputFormat : null,
    outputFormat: q.kind === "CODING" ? q.outputFormat : null, constraints: q.kind === "CODING" ? q.constraints : null,
    cpuTimeMs: q.kind === "CODING" ? q.cpuTimeMs : null, wallTimeMs: q.kind === "CODING" ? q.wallTimeMs : null, memoryKb: q.kind === "CODING" ? q.memoryKb : null };
}
export function childFields(q: QuestionInput) {
  return { options: q.kind === "MCQ" ? q.options.map((o, index) => ({ ...o, position: index + 1 })) : [],
    tests: q.kind === "CODING" ? q.tests.map((t, index) => ({ ...t, position: index + 1 })) : [],
    languages: q.kind === "CODING" ? q.languages : [] };
}
export async function saveQuestion(user: PublicUser, id: string, revision: number, q: QuestionInput, itemId?: string) {
  if (!itemId) assertCanGenerateAssessments(user);
  return mutateDraft(user, id, revision, async (tx, version) => {
    if (q.kind === "CODING" && q.languages.some(l => !version.supportedLanguages.includes(l.language))) throw new ApiError(400, "Question language is not enabled in assessment settings.");
    if (q.kind === "MCQ" && !version.negativeMarking && Number(q.negativePenalty) !== 0) throw new ApiError(400, "Enable negative marking in assessment settings before assigning a penalty.");
    const children = childFields(q);
    if (itemId) {
      const item = version.items.find(i => i.id === itemId);
      if (!item || item.questionVersion.state !== "DRAFT") throw new ApiError(404, "Editable question not found.");
      // Keep the question kind stable to avoid accidental type conversion/data loss.
      if (item.questionVersion.kind !== q.kind) throw new ApiError(400, "Remove and recreate a draft question to change its type.");
      await tx.questionVersion.update({ where: { id: item.questionVersionId }, data: { ...questionFields(q),
        origin: item.questionVersion.origin === "AI" ? "AI_EDITED" : item.questionVersion.origin,
        options: { deleteMany: {}, create: children.options }, tests: { deleteMany: {}, create: children.tests }, languages: { deleteMany: {}, create: children.languages } } });
      await tx.assessmentItem.update({ where: { id: item.id }, data: { marks: q.marks, negativePenalty: q.negativePenalty } });
    } else {
      const existingKinds = version.items.map(item => item.questionVersion.kind);
      if (version.items.length + version.projectItems.length >= 20) throw new ApiError(400, "This assessment supports up to 20 total questions and project tasks.");
      if (!canAddQuestion(q.kind, existingKinds, version)) {
        const target = q.kind === "MCQ" ? version.desiredMcqCount : version.desiredCodingCount;
        if (existingKinds.filter(kind => kind === q.kind).length >= target) {
          throw new ApiError(400, `The configured target of ${target} ${q.kind === "MCQ" ? "MCQ" : "coding"} questions has been reached.`);
        }
        throw new ApiError(400, "This prototype supports up to 20 questions per assessment.");
      }
      const question = await tx.question.create({ data: { organizationId: version.assessment.organizationId, ownerId: user.id } });
      const qVersion = await tx.questionVersion.create({ data: { questionId: question.id, ...questionFields(q), options: { create: children.options }, tests: { create: children.tests }, languages: { create: children.languages } } });
      await tx.assessmentItem.create({ data: { assessmentVersionId: id, questionVersionId: qVersion.id,
        position: Math.max(0, ...version.items.map(i => i.position), ...version.projectItems.map(i => i.position)) + 1, marks: q.marks, negativePenalty: q.negativePenalty } });
    }
  });
}
export async function deleteQuestion(user: PublicUser, id: string, revision: number, itemId: string) {
  return mutateDraft(user, id, revision, async (tx, version) => {
    const item = version.items.find(i => i.id === itemId);
    if (!item || item.questionVersion.state !== "DRAFT") throw new ApiError(404, "Editable question not found.");
    await tx.assessmentItem.delete({ where: { id: item.id } });
    // Retain the detached authoring question identity/version for future reuse and audit.
  });
}
export async function getPreview(user: PublicUser, id: string) {
  const draft = await getDraft(user, id);
  const warnings = [draft.state === "PUBLISHED" ? "Published version: immutable. Accepted candidates may start one server-timed attempt. Grading is not enabled yet." : "Author preview only. Check validation status separately before publishing."];
  const mcq = draft.items.filter(i => i.question.kind === "MCQ").length;
  const coding = draft.items.length - mcq;
  if (mcq !== draft.settings.desiredMcqCount || coding !== draft.settings.desiredCodingCount) warnings.push("Question counts do not match the assessment targets.");
  if (!new Prisma.Decimal(draft.totalMarks).equals(draft.settings.targetMarks)) warnings.push("Question marks do not match the target total.");
  if (coding && draft.state !== "PUBLISHED") warnings.push("Coding questions require successful validation for this exact revision and recruiter review before publishing.");
  if (!draft.settings.negativeMarking && draft.items.some(i => Number(i.question.negativePenalty) > 0)) warnings.push("Existing question penalties conflict with disabled negative marking.");
  if (draft.items.some(i => i.question.kind === "CODING" && i.question.languages.some(l => !draft.settings.supportedLanguages.includes(l.language)))) warnings.push("A coding language is no longer enabled in assessment settings.");
  if (draft.projectItems?.length) warnings.push("Multi-file project items are included in this preview. They cannot be published until isolated runtime validation and private grading are enabled.");
  return { revision: draft.revision, publishable: false, warnings, preview: candidatePreview(draft) };
}
