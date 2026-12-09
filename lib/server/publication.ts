import "server-only";
import { Prisma } from "@prisma/client";
import type { PublicUser } from "../auth/contracts";
import { db } from "./db";
import { ApiError } from "./http";
import { assertCanGenerateAssessments, authoringDTO, loadAuthoringVersion } from "./authoring";
import { POLICY, contentDigest, eligible, executionProfile, sameValidationContent, structuralIssues, validationTasks, type ValidationProfile } from "../validation/core";
import { activeProjectRuntimeProfile } from "../project-assessments/runtime-profiles";
import { projectSubmissionDigest } from "./project-assessments/digest";
import { referenceProjectFiles } from "../project-assessments/reference";
async function lock(tx: Prisma.TransactionClient, id: string) { await tx.$queryRaw `SELECT id FROM "AssessmentVersion" WHERE id=${id}::uuid FOR UPDATE`; }
async function limitVersionLock(tx: Prisma.TransactionClient) {
    await tx.$queryRaw`SELECT set_config('lock_timeout', '3000ms', true), set_config('idle_in_transaction_session_timeout', '15000ms', true)`;
}
function isRetryableTransactionError(error: unknown) {
    return error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P1017" || error.code === "P2028" || (error.code === "P2010" && String(error.meta?.code) === "55P03"));
}
function profile() { try {
    return executionProfile();
}
catch {
    throw new ApiError(503, "Judge0 configuration is incomplete. No validation was queued.");
} }
function validationProfile(draft: ReturnType<typeof authoringDTO>): ValidationProfile {
    return draft.items.some(item => item.question.kind === "CODING") ? profile() : { projectOnly: true };
}
function projectValidationInputs(draft: ReturnType<typeof authoringDTO>) {
    return (draft.projectItems ?? []).map(item => {
        const runtime = activeProjectRuntimeProfile(item.project.runtimeProfileId);
        if (runtime.status !== "ENABLED" || !runtime.imageDigest)
            throw new ApiError(503, `The isolated runtime for project "${item.project.title}" is not enabled.`);
        const graders = item.project.files.filter(file => file.role === "PRIVATE_GRADER" && file.content.trim());
        return {
            projectItemId: item.id,
            runtimeProfileId: runtime.id,
            imageDigest: runtime.imageDigest,
            referenceDigest: projectSubmissionDigest(referenceProjectFiles(item.project.files)),
            privateTestDigest: projectSubmissionDigest(graders),
        };
    });
}
function projectValidationReady(cases: Array<{ projectItemId: string; runtimeProfileId: string; imageDigest: string; referenceDigest: string; privateTestDigest: string; state: string }>, draft: ReturnType<typeof authoringDTO>) {
    const expected = projectValidationInputs(draft);
    return expected.length === cases.length && expected.every(input => {
        const result = cases.find(value => value.projectItemId === input.projectItemId);
        return result?.state === "PASSED" && result.runtimeProfileId === input.runtimeProfileId && result.imageDigest === input.imageDigest && result.referenceDigest === input.referenceDigest && result.privateTestDigest === input.privateTestDigest;
    });
}
export async function validationStatus(user: PublicUser, id: string) {
    try {
        return await db.$transaction(async (tx) => {
            const version = await loadAuthoringVersion(tx, user, id), draft = authoringDTO(version);
            const run = await tx.assessmentValidation.findUnique({ where: { assessmentVersionId_revision: { assessmentVersionId: id, revision: draft.revision } }, include: { cases: { orderBy: { ordinal: "asc" }, select: { itemId: true, language: true, testPosition: true, state: true, statusId: true, verdict: true, time: true, memory: true } }, projectCases: { select: { projectItemId: true, runtimeProfileId: true, imageDigest: true, referenceDigest: true, privateTestDigest: true, state: true } } } });
            let ready = false;
            let configurationNotice: string | undefined;
            try {
                projectValidationInputs(draft);
                ready = eligible(run, draft, validationProfile(draft)) && projectValidationReady(run?.projectCases ?? [], draft);
                if (run?.state === "PASSED" && !ready)
                    configurationNotice = "Validation execution settings or policy changed. Save a new draft revision and validate again.";
            }
            catch {
                configurationNotice = draft.projectItems?.length
                    ? "A configured and verified isolated project runtime is required before publishing."
                    : "Judge0 configuration is incomplete; publishing is unavailable.";
            }
            const aiReviewRequired = Boolean(draft.aiReviewJobId);
            return { configurationNotice, aiReviewRequired, revision: draft.revision, state: draft.state, structuralIssues: structuralIssues(draft), publishable: draft.state === "DRAFT" && ready && !aiReviewRequired, run: run ? { id: run.id, state: run.state, revision: run.revision, policyVersion: run.policyVersion, issues: run.issues, createdAt: run.createdAt, finishedAt: run.finishedAt, leaseUntil: run.leaseUntil, cases: run.cases, projectCases: run.projectCases.map(item => ({ projectItemId: item.projectItemId, state: item.state })) } : null };
        }, { maxWait: 5000, timeout: 15000 });
    }
    catch (error) {
        if (isRetryableTransactionError(error))
            throw new ApiError(503, "Validation status is temporarily unavailable. Refresh again shortly.");
        throw error;
    }
}
export async function queueValidation(user: PublicUser, id: string, revision: number) {
    try {
        return await db.$transaction(async (tx) => {
            await limitVersionLock(tx);
            await lock(tx, id);
            const version = await loadAuthoringVersion(tx, user, id), draft = authoringDTO(version);
            const configured = validationProfile(draft);
            if (draft.state !== "DRAFT" || draft.revision !== revision)
                throw new ApiError(409, "Draft changed or is published. Reload before validating.");
            const existing = await tx.assessmentValidation.findUnique({ where: { assessmentVersionId_revision: { assessmentVersionId: id, revision } }, include: { projectCases: true } });
            if (existing) {
                if (existing.state === "UNAVAILABLE") {
                    if (!sameValidationContent(existing, draft))
                        throw new ApiError(409, "The draft content changed after this validation. Reload and validate the current draft revision.");
                    if (existing.policyVersion !== POLICY || !eligible({ ...existing, state: "PASSED" }, draft, configured))
                        throw new ApiError(409, "Judge0 execution settings changed since this validation. Save the draft to a new revision before retrying.");
                    const expectedProjects = projectValidationInputs(draft);
                    const projectConfigurationMatches = expectedProjects.length === existing.projectCases.length && expectedProjects.every(expected => {
                        const stored = existing.projectCases.find(value => value.projectItemId === expected.projectItemId);
                        return stored?.runtimeProfileId === expected.runtimeProfileId && stored.imageDigest === expected.imageDigest && stored.referenceDigest === expected.referenceDigest && stored.privateTestDigest === expected.privateTestDigest;
                    });
                    if (!projectConfigurationMatches)
                        throw new ApiError(409, "A project runtime or grader changed. Save the assessment to a new revision and validate again.");
                    await tx.validationCase.updateMany({ where: { validationId: existing.id }, data: { state: "PENDING", judgeToken: null, submittedAt: null, statusId: null, verdict: null, time: null, memory: null } });
                    await tx.projectValidationCase.updateMany({ where: { validationId: existing.id }, data: { state: "PENDING", runnerJobId: null, attempts: 0, errorCode: null, caseResults: Prisma.JsonNull } });
                    await tx.assessmentValidation.update({ where: { id: existing.id }, data: { state: "QUEUED", leaseOwner: null, leaseUntil: null, finishedAt: null, issues: [] } });
                    await tx.auditLog.create({ data: { actorId: user.id, organizationId: draft.organizationId, action: "ASSESSMENT_VALIDATION_RETRIED", entityType: "AssessmentValidation", entityId: existing.id } });
                } else if (existing.state === "FAILED") {
                    throw new ApiError(409, "Validation failed for this saved revision. Review the reported issues, correct the affected question or settings, and save to create a new draft revision. You do not need a new assessment version.");
                }
                return { id: existing.id };
            }
            const issues = structuralIssues(draft), tasks = issues.length ? [] : validationTasks(draft), projectTasks = issues.length ? [] : projectValidationInputs(draft);
            // A bounded organization backlog avoids unlimited reference-execution requests.
            const active = await tx.assessmentValidation.count({ where: { state: { in: ["QUEUED", "RUNNING"] }, assessmentVersion: { assessment: { organizationId: draft.organizationId } } } });
            if (active >= 10)
                throw new ApiError(429, "Organization validation queue is full. Wait for existing jobs.");
            const run = await tx.assessmentValidation.create({ data: { assessmentVersionId: id, revision, requestedById: user.id, snapshot: draft as unknown as Prisma.InputJsonValue, digest: contentDigest(draft), policyVersion: POLICY, executionProfile: configured, issues, state: issues.length ? "FAILED" : "QUEUED", finishedAt: issues.length ? new Date() : null, cases: { create: tasks.map((t, index) => ({ ...t, ordinal: index + 1 })) }, projectCases: { create: projectTasks } } });
            await tx.auditLog.create({ data: { actorId: user.id, organizationId: draft.organizationId, action: "ASSESSMENT_VALIDATION_REQUESTED", entityType: "AssessmentValidation", entityId: run.id, details: { revision, tasks: tasks.length + projectTasks.length } } });
            return { id: run.id };
        }, { maxWait: 5000, timeout: 15000 });
    } catch (error) {
        if (isRetryableTransactionError(error))
            throw new ApiError(503, "Validation is temporarily blocked by another draft update. Wait a few seconds and retry.");
        throw error;
    }
}
export async function publishAssessment(user: PublicUser, id: string, revision: number) {
    assertCanGenerateAssessments(user);
    try {
        return await db.$transaction(async (tx) => {
            await limitVersionLock(tx);
            await lock(tx, id);
            const version = await loadAuthoringVersion(tx, user, id), draft = authoringDTO(version);
            if (draft.state === "PUBLISHED") {
                if (draft.revision === revision)
                    return { draft };
                throw new ApiError(409, "Version already published.");
            }
            if (draft.revision !== revision)
                throw new ApiError(409, "Draft changed. Reload before publishing.");
            const unreviewedAiJob = await tx.aiGenerationJob.findFirst({
                where: { assessmentVersionId: id, status: "NEEDS_REVIEW" },
                select: { id: true },
            });
            if (unreviewedAiJob)
                throw new ApiError(409, "Review the AI-generated assessment and mark it reviewed before publishing.");
            const run = await tx.assessmentValidation.findUnique({ where: { assessmentVersionId_revision: { assessmentVersionId: id, revision } }, include: { projectCases: true } });
            if (!eligible(run, draft, validationProfile(draft)) || !projectValidationReady(run?.projectCases ?? [], draft) || structuralIssues(draft).length)
                throw new ApiError(409, "Successful validation of the exact current revision is required.");
            if (draft.settings.closesAt && new Date(draft.settings.closesAt) <= new Date())
                throw new ApiError(400, "Assessment closing time has already passed.");
            await tx.questionVersion.updateMany({ where: { id: { in: version.items.map(i => i.questionVersionId) }, state: "DRAFT" }, data: { state: "FROZEN" } });
            await tx.assessmentVersion.update({ where: { id }, data: { state: "PUBLISHED", publishedAt: new Date() } });
            await tx.assessment.update({ where: { id: version.assessmentId }, data: { updatedAt: new Date() } });
            await tx.auditLog.create({ data: { actorId: user.id, organizationId: draft.organizationId, action: "ASSESSMENT_PUBLISHED", entityType: "AssessmentVersion", entityId: id, details: { revision, validationId: run!.id, policyVersion: POLICY, digest: run!.digest } } });
            return { draft: authoringDTO(await loadAuthoringVersion(tx, user, id)) };
        }, { maxWait: 5000, timeout: 15000 });
    } catch (error) {
        if (isRetryableTransactionError(error))
            throw new ApiError(503, "The draft is temporarily busy. Wait a few seconds and retry.");
        throw error;
    }
}
export async function clonePublished(user: PublicUser, id: string) {
    assertCanGenerateAssessments(user);
    return db.$transaction(async (tx) => {
        // Serialize clones across all versions of the same assessment.
        const source = await loadAuthoringVersion(tx, user, id);
        await tx.$queryRaw `SELECT id FROM "Assessment" WHERE id=${source.assessmentId}::uuid FOR UPDATE`;
        const v = await loadAuthoringVersion(tx, user, id);
        if (v.state !== "PUBLISHED")
            throw new ApiError(409, "Only a published version can be copied into a new draft.");
        const existing = await tx.assessmentVersion.findFirst({ where: { assessmentId: v.assessmentId, state: "DRAFT" } });
        if (existing)
            return { id: existing.id };
        const latest = await tx.assessmentVersion.aggregate({ where: { assessmentId: v.assessmentId }, _max: { version: true } }), draft = authoringDTO(v);
        const { topicWeights, opensAt, closesAt, ...settings } = draft.settings;
        const next = await tx.assessmentVersion.create({ data: { assessmentId: v.assessmentId, version: (latest._max.version ?? 0) + 1, ...settings, proctorMode: "CAMERA_SCREEN", opensAt: opensAt ? new Date(opensAt) : null, closesAt: closesAt ? new Date(closesAt) : null, topicWeights: { create: topicWeights } } });
        for (const item of v.items) {
            const q = item.questionVersion;
            const identity = await tx.question.create({ data: { organizationId: v.assessment.organizationId, ownerId: v.assessment.ownerId } });
            const copy = await tx.questionVersion.create({ data: { questionId: identity.id, kind: q.kind, title: q.title, statement: q.statement, topic: q.topic, difficulty: q.difficulty, explanation: q.explanation, inputFormat: q.inputFormat, outputFormat: q.outputFormat, constraints: q.constraints, cpuTimeMs: q.cpuTimeMs, wallTimeMs: q.wallTimeMs, memoryKb: q.memoryKb,
                    options: { create: q.options.map(o => ({ position: o.position, text: o.text, isCorrect: o.isCorrect })) }, tests: { create: q.tests.map(t => ({ position: t.position, visibility: t.visibility, input: t.input, expectedOutput: t.expectedOutput, explanation: t.explanation, weight: t.weight })) }, languages: { create: q.languages.map(l => ({ language: l.language, executionMode: l.executionMode, starterCode: l.starterCode, testHarnessCode: l.testHarnessCode, referenceSolution: l.referenceSolution })) } } });
            await tx.assessmentItem.create({ data: { assessmentVersionId: next.id, questionVersionId: copy.id, position: item.position, marks: item.marks, negativePenalty: item.negativePenalty } });
        }
        for (const item of v.projectItems) {
            const project = item.projectDraft;
            const copy = await tx.projectDraft.create({
                data: {
                    assessmentVersionId: next.id, createdById: user.id, revision: 1, state: "DRAFT",
                    title: project.title, description: project.description, difficulty: project.difficulty,
                    durationMinutes: project.durationMinutes, runtimeProfileId: project.runtimeProfileId,
                    commands: project.commands as Prisma.InputJsonValue, previewEnabled: project.previewEnabled, previewPort: project.previewPort,
                    contentHash: project.contentHash,
                    files: { create: project.files.map(file => ({ path: file.path, role: file.role, encoding: file.encoding, content: file.content, sizeBytes: file.sizeBytes, sha256: file.sha256, editable: file.editable })) },
                },
            });
            await tx.projectAssessmentItem.create({ data: { assessmentVersionId: next.id, projectDraftId: copy.id, position: item.position, marks: item.marks } });
        }
        await tx.assessment.update({ where: { id: v.assessmentId }, data: { updatedAt: new Date() } });
        await tx.auditLog.create({ data: { actorId: user.id, organizationId: draft.organizationId, action: "ASSESSMENT_VERSION_CLONED", entityType: "AssessmentVersion", entityId: next.id, details: { sourceVersionId: id } } });
        return { id: next.id };
    }, { timeout: 20000 });
}
