import 'server-only';
import { Prisma } from '@prisma/client';
import type { PublicUser } from '../auth/contracts';
import { db } from './db';
import { ApiError } from './http';
import { deadlineFor, windowState, isDue, sameAnswer, MAX_CODE_REVISIONS, type AnswerInput } from '../attempts/core';
const txOptions = { timeout: 15000, maxWait: 10000 };
type Tx = Prisma.TransactionClient;
// The database clock, sampled AFTER acquiring locks, is authoritative.
export async function databaseNow(tx: Tx) { const [r] = await tx.$queryRaw<{
    now: Date;
}[]> `SELECT clock_timestamp() AS now`; return r.now; }
async function eligible(tx: Tx, user: PublicUser, id: string) {
    await tx.$queryRaw `SELECT id FROM "Invitation" WHERE id=${id}::uuid FOR UPDATE`;
    const inv = await tx.invitation.findUnique({ where: { id }, include: { assessmentVersion: { include: { assessment: { include: { organization: true } } } } } });
    const u = await tx.user.findUnique({ where: { id: user.id }, select: { email: true, status: true } });
    if (!inv || inv.candidateId !== user.id || inv.state !== 'ACCEPTED' || !u || u.status !== 'ACTIVE' || u.email !== inv.email || inv.assessmentVersion.state !== 'PUBLISHED' || inv.assessmentVersion.assessment.archivedAt || inv.assessmentVersion.assessment.organization.status !== 'ACTIVE')
        throw new ApiError(404, 'Assigned assessment not available.');
    return inv;
}
export async function owned(tx: Tx, user: PublicUser, id: string) {
    const identity = await tx.attempt.findUnique({ where: { id }, select: { candidateId: true, invitationId: true } });
    if (!identity || identity.candidateId !== user.id)
        throw new ApiError(404, 'Attempt not found.');
    const inv = await eligible(tx, user, identity.invitationId);
    await tx.$queryRaw `SELECT id FROM "Attempt" WHERE id=${id}::uuid FOR UPDATE`;
    const a = await tx.attempt.findUniqueOrThrow({ where: { id } });
    if (a.assessmentVersionId !== inv.assessmentVersionId)
        throw new ApiError(404, 'Attempt not found.');
    return { a, inv };
}
export async function expireAttempt(tx: Tx, a: {
    id: string;
    state: string;
    deadlineAt: Date;
}, now: Date) {
    if (a.state === 'IN_PROGRESS' && isDue(now, a.deadlineAt)) {
        const updated = await tx.attempt.update({ where: { id: a.id }, data: { state: 'EXPIRED', finalizedAt: a.deadlineAt, revision: { increment: 1 } } });
        await tx.auditLog.create({ data: { action: 'ATTEMPT_EXPIRED', entityType: 'Attempt', entityId: a.id, createdAt: now, details: { reason: 'SERVER_DEADLINE' } } });
        return updated;
    }
    return tx.attempt.findUniqueOrThrow({ where: { id: a.id } });
}
async function receipt(tx: Tx, a: Awaited<ReturnType<typeof expireAttempt>>, now: Date) {
    const answers = await tx.attemptAnswer.findMany({ where: { attemptId: a.id }, select: { optionId: true, codeSubmission: { select: { sourceCode: true } } } });
    const totalQuestions = await tx.assessmentItem.count({ where: { assessmentVersionId: a.assessmentVersionId } });
    return { id: a.id, state: a.state, revision: a.revision, startedAt: a.startedAt.toISOString(), deadlineAt: a.deadlineAt.toISOString(), finalizedAt: a.finalizedAt?.toISOString() ?? null, serverNow: now.toISOString(), answeredCount: answers.filter(r => r.optionId || r.codeSubmission?.sourceCode.trim()).length, totalQuestions };
}
export async function assignmentAttempt(user: PublicUser, id: string) {
    return db.$transaction(async (tx) => {
        await eligible(tx, user, id);
        const existing = await tx.attempt.findUnique({ where: { invitationId: id } });
        if (!existing)
            return { attempt: null };
        await tx.$queryRaw `SELECT id FROM "Attempt" WHERE id=${existing.id}::uuid FOR UPDATE`;
        const now = await databaseNow(tx), a = await expireAttempt(tx, await tx.attempt.findUniqueOrThrow({ where: { id: existing.id } }), now);
        return { attempt: await receipt(tx, a, now) };
    }, txOptions);
}
export async function startAttempt(user: PublicUser, id: string) {
    return db.$transaction(async (tx) => {
        const inv = await eligible(tx, user, id), v = inv.assessmentVersion;
        const existing = await tx.attempt.findUnique({ where: { candidateId_assessmentVersionId: { candidateId: user.id, assessmentVersionId: v.id } } });
        if (existing) {
            await tx.$queryRaw `SELECT id FROM "Attempt" WHERE id=${existing.id}::uuid FOR UPDATE`;
            const now = await databaseNow(tx);
            return { attempt: await receipt(tx, await expireAttempt(tx, await tx.attempt.findUniqueOrThrow({ where: { id: existing.id } }), now), now) };
        }
        const now = await databaseNow(tx), window = windowState(now, v.opensAt, v.closesAt);
        if (window !== 'OPEN')
            throw new ApiError(409, window === 'NOT_OPEN' ? 'Assessment is not open yet.' : 'Assessment is closed.');
        if (v.attemptLimit !== 1)
            throw new ApiError(409, 'Only one attempt per candidate/version is supported in this release.');
        if (!await tx.assessmentItem.count({ where: { assessmentVersionId: v.id } }))
            throw new ApiError(409, 'Assessment has no questions; contact the recruiter.');
        const a = await tx.attempt.create({ data: { invitationId: id, candidateId: user.id, assessmentVersionId: v.id, startedAt: now, deadlineAt: deadlineFor(now, v.durationMinutes, v.closesAt) } });
        await tx.auditLog.create({ data: { actorId: user.id, organizationId: v.assessment.organizationId, action: 'ATTEMPT_STARTED', entityType: 'Attempt', entityId: a.id, createdAt: now, details: { version: v.version } } });
        return { attempt: await receipt(tx, a, now) };
    }, txOptions);
}
const candidateItemSelect = { id: true, position: true, marks: true, negativePenalty: true, questionVersion: { select: { kind: true, title: true, statement: true, inputFormat: true, outputFormat: true, constraints: true, cpuTimeMs: true, wallTimeMs: true, memoryKb: true, options: { orderBy: { position: 'asc' }, select: { id: true, position: true, text: true } }, tests: { where: { visibility: 'SAMPLE' }, orderBy: { position: 'asc' }, select: { position: true, input: true, expectedOutput: true, explanation: true } }, languages: { select: { language: true, executionMode: true, starterCode: true } } } } } satisfies Prisma.AssessmentItemSelect;
export async function attemptDetails(user: PublicUser, id: string) {
    return db.$transaction(async (tx) => {
        const { a: loaded, inv } = await owned(tx, user, id), now = await databaseNow(tx), a = await expireAttempt(tx, loaded, now), v = inv.assessmentVersion;
        const base = { attempt: await receipt(tx, a, now), assessment: { title: v.title, version: v.version, maximumMarks: v.targetMarks.toFixed(2), negativeMarking: v.negativeMarking } };
        if (a.state !== 'IN_PROGRESS')
            return { ...base, questions: [] };
        // Query-level allowlist. Hidden tests, correctness flags and reference solutions are never selected.
        const items = await tx.assessmentItem.findMany({ where: { assessmentVersionId: v.id }, orderBy: { position: 'asc' }, select: candidateItemSelect });
        const answers = await tx.attemptAnswer.findMany({ where: { attemptId: id }, select: { itemId: true, revision: true, optionId: true, codeSubmission: { select: { language: true, sourceCode: true } } } });
        return { ...base, questions: items.map(i => { const q = i.questionVersion, answer = answers.find(a => a.itemId === i.id); return { id: i.id, position: i.position, marks: i.marks.toFixed(2), negativePenalty: i.negativePenalty.toFixed(2), kind: q.kind, title: q.title, statement: q.statement, inputFormat: q.inputFormat, outputFormat: q.outputFormat, constraints: q.constraints, cpuTimeMs: q.cpuTimeMs, wallTimeMs: q.wallTimeMs, memoryKb: q.memoryKb, options: q.options, samples: q.tests, languages: q.languages.filter(l => v.supportedLanguages.includes(l.language)), answer: answer ? { revision: answer.revision, optionId: answer.optionId, codeSubmission: answer.codeSubmission } : { revision: 0, optionId: null, codeSubmission: null } }; }) };
    }, txOptions);
}
export async function saveAttemptAnswer(user: PublicUser, id: string, itemId: string, input: AnswerInput) {
    return db.$transaction(async (tx) => {
        const { a, inv } = await owned(tx, user, id), now = await databaseNow(tx);
        if (a.state !== 'IN_PROGRESS' || isDue(now, a.deadlineAt)) {
            const closed = await expireAttempt(tx, a, now);
            return { closed: true, attempt: await receipt(tx, closed, now) };
        }
        const item = await tx.assessmentItem.findFirst({ where: { id: itemId, assessmentVersionId: a.assessmentVersionId }, select: { id: true, questionVersion: { select: { id: true, kind: true, languages: { select: { language: true } } } } } });
        if (!item || item.questionVersion.kind !== input.kind)
            throw new ApiError(400, 'Question/type does not belong to this attempt.');
        if (input.kind === 'MCQ' && input.optionId && !await tx.mCQOption.findFirst({ where: { id: input.optionId, questionVersionId: item.questionVersion.id }, select: { id: true } }))
            throw new ApiError(400, 'Option does not belong to this question.');
        if (input.kind === 'CODING' && (!inv.assessmentVersion.supportedLanguages.includes(input.language) || !item.questionVersion.languages.some(l => l.language === input.language)))
            throw new ApiError(400, 'Language is not enabled for this question.');
        const current = await tx.attemptAnswer.findUnique({ where: { attemptId_itemId: { attemptId: id, itemId } }, include: { codeSubmission: true } });
        if (sameAnswer(current, input))
            return { closed: false, answerRevision: current?.revision ?? 0, attempt: await receipt(tx, a, now) };
        if ((current?.revision ?? 0) !== input.revision)
            throw new ApiError(409, 'Answer changed in another request or tab. Keep a copy of unsaved work, then reload the saved attempt.');
        let codeSubmissionId: string | null = null;
        if (input.kind === 'CODING') {
            if (await tx.codeSubmission.count({ where: { attemptId: id } }) >= MAX_CODE_REVISIONS)
                throw new ApiError(409, 'Saved code revision limit reached. Keep a local copy and contact the recruiter. Existing saved code can still be submitted.');
            const code = await tx.codeSubmission.create({ data: { attemptId: id, itemId, revision: (current?.revision ?? 0) + 1, language: input.language, sourceCode: input.sourceCode, createdAt: now } });
            codeSubmissionId = code.id;
        }
        const data = { optionId: input.kind === 'MCQ' ? input.optionId : null, codeSubmissionId, revision: (current?.revision ?? 0) + 1 };
        const answer = current ? await tx.attemptAnswer.update({ where: { id: current.id }, data }) : await tx.attemptAnswer.create({ data: { attemptId: id, itemId, ...data } });
        const updated = await tx.attempt.update({ where: { id }, data: { revision: { increment: 1 } } });
        return { closed: false, answerRevision: answer.revision, attempt: await receipt(tx, updated, now) };
    }, txOptions);
}
export async function submitAttempt(user: PublicUser, id: string, revision: number) {
    return db.$transaction(async (tx) => {
        const { a, inv } = await owned(tx, user, id), now = await databaseNow(tx);
        if (a.state !== 'IN_PROGRESS' || isDue(now, a.deadlineAt))
            return { attempt: await receipt(tx, await expireAttempt(tx, a, now), now) };
        if (a.revision !== revision)
            throw new ApiError(409, 'Saved answers changed. Review/reload the saved attempt before final submission.');
        // One database statement samples the decision time once, even at the boundary.
        await tx.$executeRaw `WITH moment AS MATERIALIZED (SELECT date_trunc('milliseconds',clock_timestamp()) AS t) UPDATE "Attempt" a SET state=CASE WHEN moment.t<a."deadlineAt" THEN 'SUBMITTED'::"AttemptState" ELSE 'EXPIRED'::"AttemptState" END, "finalizedAt"=CASE WHEN moment.t<a."deadlineAt" THEN moment.t ELSE a."deadlineAt" END, revision=a.revision+1,"updatedAt"=moment.t FROM moment WHERE a.id=${id}::uuid`;
        const final = await tx.attempt.findUniqueOrThrow({ where: { id } });
        await tx.auditLog.create({ data: { actorId: user.id, organizationId: inv.assessmentVersion.assessment.organizationId, action: final.state === 'SUBMITTED' ? 'ATTEMPT_SUBMITTED' : 'ATTEMPT_EXPIRED', entityType: 'Attempt', entityId: id, createdAt: await databaseNow(tx), details: { version: inv.assessmentVersion.version } } });
        return { attempt: await receipt(tx, final, now) };
    }, txOptions);
}
