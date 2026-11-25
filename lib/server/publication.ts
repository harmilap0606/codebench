import "server-only";
import { Prisma } from "@prisma/client";
import type { PublicUser } from "../auth/contracts";
import { db } from "./db";
import { ApiError } from "./http";
import { assertCanGenerateAssessments, authoringDTO, loadAuthoringVersion } from "./authoring";
import { POLICY, contentDigest, eligible, executionProfile, sameValidationContent, structuralIssues, validationTasks } from "../validation/core";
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
export async function validationStatus(user: PublicUser, id: string) {
    try {
        return await db.$transaction(async (tx) => {
            const version = await loadAuthoringVersion(tx, user, id), draft = authoringDTO(version);
            const run = await tx.assessmentValidation.findUnique({ where: { assessmentVersionId_revision: { assessmentVersionId: id, revision: draft.revision } }, include: { cases: { orderBy: { ordinal: "asc" }, select: { itemId: true, language: true, testPosition: true, state: true, statusId: true, verdict: true, time: true, memory: true } } } });
            let ready = false;
            let configurationNotice: string | undefined;
            try {
                ready = eligible(run, draft, executionProfile());
                if (run?.state === "PASSED" && !ready)
                    configurationNotice = "Validation execution settings or policy changed. Save a new draft revision and validate again.";
            }
            catch {
                configurationNotice = "Judge0 configuration is incomplete; publishing is unavailable.";
            }
            const aiReviewRequired = Boolean(draft.aiReviewJobId);
            return { configurationNotice, aiReviewRequired, revision: draft.revision, state: draft.state, structuralIssues: structuralIssues(draft), publishable: draft.state === "DRAFT" && ready && !aiReviewRequired, run: run ? { id: run.id, state: run.state, revision: run.revision, policyVersion: run.policyVersion, issues: run.issues, createdAt: run.createdAt, finishedAt: run.finishedAt, leaseUntil: run.leaseUntil, cases: run.cases } : null };
        }, { maxWait: 5000, timeout: 15000 });
    }
    catch (error) {
        if (isRetryableTransactionError(error))
            throw new ApiError(503, "Validation status is temporarily unavailable. Refresh again shortly.");
        throw error;
    }
}
export async function queueValidation(user: PublicUser, id: string, revision: number) {
    const configured = profile();
    try {
        return await db.$transaction(async (tx) => {
            await limitVersionLock(tx);
            await lock(tx, id);
            const version = await loadAuthoringVersion(tx, user, id), draft = authoringDTO(version);
            if (draft.state !== "DRAFT" || draft.revision !== revision)
                throw new ApiError(409, "Draft changed or is published. Reload before validating.");
            const existing = await tx.assessmentValidation.findUnique({ where: { assessmentVersionId_revision: { assessmentVersionId: id, revision } } });
            if (existing) {
                if (existing.state === "UNAVAILABLE") {
                    if (!sameValidationContent(existing, draft))
                        throw new ApiError(409, "The draft content changed after this validation. Reload and validate the current draft revision.");
                    if (existing.policyVersion !== POLICY || !eligible({ ...existing, state: "PASSED" }, draft, configured))
                        throw new ApiError(409, "Judge0 execution settings changed since this validation. Save the draft to a new revision before retrying.");
                    await tx.validationCase.updateMany({ where: { validationId: existing.id }, data: { state: "PENDING", judgeToken: null, submittedAt: null, statusId: null, verdict: null, time: null, memory: null } });
                    await tx.assessmentValidation.update({ where: { id: existing.id }, data: { state: "QUEUED", leaseOwner: null, leaseUntil: null, finishedAt: null, issues: [] } });
                    await tx.auditLog.create({ data: { actorId: user.id, organizationId: draft.organizationId, action: "ASSESSMENT_VALIDATION_RETRIED", entityType: "AssessmentValidation", entityId: existing.id } });
                } else if (existing.state === "FAILED") {
                    throw new ApiError(409, "Validation failed for this saved revision. Review the reported issues, correct the affected question or settings, and save to create a new draft revision. You do not need a new assessment version.");
                }
                return { id: existing.id };
            }
            const issues = structuralIssues(draft), tasks = issues.length ? [] : validationTasks(draft);
            // A bounded organization backlog avoids unlimited reference-execution requests.
            const active = await tx.assessmentValidation.count({ where: { state: { in: ["QUEUED", "RUNNING"] }, assessmentVersion: { assessment: { organizationId: draft.organizationId } } } });
            if (active >= 10)
                throw new ApiError(429, "Organization validation queue is full. Wait for existing jobs.");
            const run = await tx.assessmentValidation.create({ data: { assessmentVersionId: id, revision, requestedById: user.id, snapshot: draft as unknown as Prisma.InputJsonValue, digest: contentDigest(draft), policyVersion: POLICY, executionProfile: configured, issues, state: issues.length ? "FAILED" : "QUEUED", finishedAt: issues.length ? new Date() : null, cases: { create: tasks.map((t, index) => ({ ...t, ordinal: index + 1 })) } } });
            await tx.auditLog.create({ data: { actorId: user.id, organizationId: draft.organizationId, action: "ASSESSMENT_VALIDATION_REQUESTED", entityType: "AssessmentValidation", entityId: run.id, details: { revision, tasks: tasks.length } } });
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
            const run = await tx.assessmentValidation.findUnique({ where: { assessmentVersionId_revision: { assessmentVersionId: id, revision } } });
            if (!eligible(run, draft, profile()) || structuralIssues(draft).length)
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
        const next = await tx.assessmentVersion.create({ data: { assessmentId: v.assessmentId, version: (latest._max.version ?? 0) + 1, ...settings, opensAt: opensAt ? new Date(opensAt) : null, closesAt: closesAt ? new Date(closesAt) : null, topicWeights: { create: topicWeights } } });
        for (const item of v.items) {
            const q = item.questionVersion;
            const identity = await tx.question.create({ data: { organizationId: v.assessment.organizationId, ownerId: v.assessment.ownerId } });
            const copy = await tx.questionVersion.create({ data: { questionId: identity.id, kind: q.kind, title: q.title, statement: q.statement, topic: q.topic, difficulty: q.difficulty, explanation: q.explanation, inputFormat: q.inputFormat, outputFormat: q.outputFormat, constraints: q.constraints, cpuTimeMs: q.cpuTimeMs, wallTimeMs: q.wallTimeMs, memoryKb: q.memoryKb,
                    options: { create: q.options.map(o => ({ position: o.position, text: o.text, isCorrect: o.isCorrect })) }, tests: { create: q.tests.map(t => ({ position: t.position, visibility: t.visibility, input: t.input, expectedOutput: t.expectedOutput, explanation: t.explanation, weight: t.weight })) }, languages: { create: q.languages.map(l => ({ language: l.language, executionMode: l.executionMode, starterCode: l.starterCode, testHarnessCode: l.testHarnessCode, referenceSolution: l.referenceSolution })) } } });
            await tx.assessmentItem.create({ data: { assessmentVersionId: next.id, questionVersionId: copy.id, position: item.position, marks: item.marks, negativePenalty: item.negativePenalty } });
        }
        await tx.assessment.update({ where: { id: v.assessmentId }, data: { updatedAt: new Date() } });
        await tx.auditLog.create({ data: { actorId: user.id, organizationId: draft.organizationId, action: "ASSESSMENT_VERSION_CLONED", entityType: "AssessmentVersion", entityId: next.id, details: { sourceVersionId: id } } });
        return { id: next.id };
    }, { timeout: 20000 });
}
