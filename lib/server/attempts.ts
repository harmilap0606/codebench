import 'server-only';
import { Prisma } from '@prisma/client';
import type { PublicUser } from '../auth/contracts';
import { db } from './db';
import { ApiError } from './http';
import { deadlineFor, windowState, isDue, hasAssessmentContent, sameAnswer, MAX_CODE_REVISIONS, MAX_PROJECT_REVISIONS, type AnswerInput, type CandidateQuestion } from '../attempts/core';
import { createHash } from 'node:crypto';
import { projectSubmissionDigest } from './project-assessments/digest';
import { normalizeProjectPath } from '../project-assessments/path-policy';
import { PROCTORING_NOTICE_VERSION } from '../proctoring/core';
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
    const [answers, projectAnswers, questionCount, projectCount] = await Promise.all([
        tx.attemptAnswer.findMany({ where: { attemptId: a.id }, select: { optionId: true, codeSubmission: { select: { sourceCode: true } } } }),
        tx.projectAttemptAnswer.findMany({ where: { attemptId: a.id }, select: { submission: { select: { files: { select: { path: true } } } } } }),
        tx.assessmentItem.count({ where: { assessmentVersionId: a.assessmentVersionId } }),
        tx.projectAssessmentItem.count({ where: { assessmentVersionId: a.assessmentVersionId } }),
    ]);
    return { id: a.id, state: a.state, revision: a.revision, startedAt: a.startedAt.toISOString(), deadlineAt: a.deadlineAt.toISOString(), finalizedAt: a.finalizedAt?.toISOString() ?? null, serverNow: now.toISOString(), answeredCount: answers.filter(r => r.optionId || r.codeSubmission?.sourceCode.trim()).length + projectAnswers.filter(r => r.submission.files.length > 0).length, totalQuestions: questionCount + projectCount };
}
export async function assignmentAttempt(user: PublicUser, id: string) {
    return db.$transaction(async (tx) => {
        const invitation = await eligible(tx, user, id);
        const proctorMode = invitation.assessmentVersion.proctorMode;
        const proctoringEnabled = process.env.PROCTORING_ENABLED === 'true' && proctorMode !== 'OFF';
        const existing = await tx.attempt.findUnique({ where: { invitationId: id } });
        if (!existing)
            return { attempt: null, proctoring: { enabled: proctoringEnabled, mode: proctorMode } };
        await tx.$queryRaw `SELECT id FROM "Attempt" WHERE id=${existing.id}::uuid FOR UPDATE`;
        const now = await databaseNow(tx), a = await expireAttempt(tx, await tx.attempt.findUniqueOrThrow({ where: { id: existing.id } }), now);
        return { attempt: await receipt(tx, a, now), proctoring: { enabled: proctoringEnabled && a.proctoringConsentAt !== null, mode: proctorMode, noticeVersion: a.proctoringNoticeVersion } };
    }, txOptions);
}
export async function startAttempt(user: PublicUser, id: string, input: { proctoringConsent?: boolean; cameraOptOut?: boolean; cameraPreflight?: boolean; screenPreflight?: boolean; fullscreenPreflight?: boolean } = {}) {
    return db.$transaction(async (tx) => {
        const inv = await eligible(tx, user, id), v = inv.assessmentVersion;
        const existing = await tx.attempt.findUnique({ where: { candidateId_assessmentVersionId: { candidateId: user.id, assessmentVersionId: v.id } } });
        if (existing) {
            await tx.$queryRaw `SELECT id FROM "Attempt" WHERE id=${existing.id}::uuid FOR UPDATE`;
            const now = await databaseNow(tx);
            return { attempt: await receipt(tx, await expireAttempt(tx, await tx.attempt.findUniqueOrThrow({ where: { id: existing.id } }), now), now) };
        }
        const proctoringEnabled = process.env.PROCTORING_ENABLED === 'true' && v.proctorMode !== 'OFF';
        const cameraRequired = proctoringEnabled && (v.proctorMode === 'CAMERA' || v.proctorMode === 'CAMERA_SCREEN');
        if (proctoringEnabled && input.proctoringConsent !== true)
            throw new ApiError(400, 'Proctoring consent is required.');
        if (proctoringEnabled && input.fullscreenPreflight !== true)
            throw new ApiError(400, 'Enter fullscreen before starting the assessment.');
        if (cameraRequired && input.cameraPreflight !== true)
            throw new ApiError(400, 'Complete the required camera check before starting.');
        if (proctoringEnabled && v.proctorMode === 'CAMERA_SCREEN' && input.screenPreflight !== true)
            throw new ApiError(400, 'Complete the required entire-screen check before starting.');
        if (cameraRequired && input.cameraOptOut === true)
            throw new ApiError(400, 'Camera access is required for this assessment.');
        const now = await databaseNow(tx), window = windowState(now, v.opensAt, v.closesAt);
        if (window !== 'OPEN')
            throw new ApiError(409, window === 'NOT_OPEN' ? 'Assessment is not open yet.' : 'Assessment is closed.');
        if (v.attemptLimit !== 1)
            throw new ApiError(409, 'Only one attempt per candidate/version is supported in this release.');
        const [questionCount, projectCount] = await Promise.all([
            tx.assessmentItem.count({ where: { assessmentVersionId: v.id } }),
            tx.projectAssessmentItem.count({ where: { assessmentVersionId: v.id } }),
        ]);
        if (!hasAssessmentContent(questionCount, projectCount))
            throw new ApiError(409, 'Assessment has no questions or project tasks; contact the recruiter.');
        const consent = proctoringEnabled && input.proctoringConsent === true;
        const a = await tx.attempt.create({ data: { invitationId: id, candidateId: user.id, assessmentVersionId: v.id, startedAt: now, deadlineAt: deadlineFor(now, v.durationMinutes, v.closesAt), proctoringConsentAt: consent ? now : null, proctoringNoticeVersion: consent ? PROCTORING_NOTICE_VERSION : null, proctoringCameraOptOut: false } });
        await tx.auditLog.create({ data: { actorId: user.id, organizationId: v.assessment.organizationId, action: 'ATTEMPT_STARTED', entityType: 'Attempt', entityId: a.id, createdAt: now, details: { version: v.version } } });
        return { attempt: await receipt(tx, a, now) };
    }, txOptions);
}
const candidateItemSelect = { id: true, position: true, marks: true, negativePenalty: true, questionVersion: { select: { kind: true, title: true, statement: true, inputFormat: true, outputFormat: true, constraints: true, cpuTimeMs: true, wallTimeMs: true, memoryKb: true, options: { orderBy: { position: 'asc' }, select: { id: true, position: true, text: true } }, tests: { where: { visibility: 'SAMPLE' }, orderBy: { position: 'asc' }, select: { position: true, input: true, expectedOutput: true, explanation: true } }, languages: { select: { language: true, executionMode: true, starterCode: true } } } } } satisfies Prisma.AssessmentItemSelect;
function projectTestCommand(commands: Prisma.JsonValue) {
    if (!commands || typeof commands !== 'object' || Array.isArray(commands)) return null;
    const command = commands.test;
    if (typeof command !== 'string' || command.length > 500 || !command.trim() || /[\u0000-\u001f\u007f\u2028\u2029]/.test(command)) return null;
    return command;
}
export async function attemptDetails(user: PublicUser, id: string) {
    return db.$transaction(async (tx) => {
        const { a: loaded, inv } = await owned(tx, user, id), now = await databaseNow(tx), a = await expireAttempt(tx, loaded, now), v = inv.assessmentVersion;
        const proctoringEnabled = process.env.PROCTORING_ENABLED === 'true' && v.proctorMode !== 'OFF';
        const base = { attempt: await receipt(tx, a, now), assessment: { title: v.title, version: v.version, maximumMarks: v.targetMarks.toFixed(2), negativeMarking: v.negativeMarking }, proctoring: { enabled: proctoringEnabled && a.proctoringConsentAt !== null, cameraOptOut: a.proctoringCameraOptOut, mode: v.proctorMode, noticeVersion: a.proctoringNoticeVersion } };
        if (a.state !== 'IN_PROGRESS')
            return { ...base, questions: [] };
        // Query-level allowlist. Hidden tests, correctness flags and reference solutions are never selected.
        const [items, projects, answers, projectAnswers] = await Promise.all([
            tx.assessmentItem.findMany({ where: { assessmentVersionId: v.id }, orderBy: { position: 'asc' }, select: candidateItemSelect }),
            tx.projectAssessmentItem.findMany({ where: { assessmentVersionId: v.id }, orderBy: { position: 'asc' }, select: { id: true, position: true, marks: true, projectDraft: { select: { title: true, description: true, commands: true, files: { where: { role: { in: ['CANDIDATE', 'VISIBLE_TEST'] } }, orderBy: { path: 'asc' }, select: { path: true, role: true, content: true, editable: true } } } } } }),
            tx.attemptAnswer.findMany({ where: { attemptId: id }, select: { itemId: true, revision: true, optionId: true, codeSubmission: { select: { language: true, sourceCode: true } } } }),
            tx.projectAttemptAnswer.findMany({ where: { attemptId: id }, select: { projectItemId: true, revision: true, submission: { select: { files: { orderBy: { path: 'asc' }, select: { path: true, content: true } } } } } }),
        ]);
        const coding: CandidateQuestion[] = [];
        for (const i of items) {
            const q = i.questionVersion, answer = answers.find(a => a.itemId === i.id);
            const common = { id: i.id, position: i.position, marks: i.marks.toFixed(2), negativePenalty: i.negativePenalty.toFixed(2), title: q.title, statement: q.statement, inputFormat: q.inputFormat, outputFormat: q.outputFormat, constraints: q.constraints, cpuTimeMs: q.cpuTimeMs, wallTimeMs: q.wallTimeMs, memoryKb: q.memoryKb, options: q.options, samples: q.tests, languages: q.languages.filter(l => v.supportedLanguages.includes(l.language)) };
            if (q.kind === 'MCQ') coding.push({ ...common, kind: 'MCQ', answer: answer ? { revision: answer.revision, optionId: answer.optionId, codeSubmission: null } : { revision: 0, optionId: null, codeSubmission: null } });
            else coding.push({ ...common, kind: 'CODING', answer: answer ? { revision: answer.revision, optionId: null, codeSubmission: answer.codeSubmission } : { revision: 0, optionId: null, codeSubmission: null } });
        }
        const projectQuestions: CandidateQuestion[] = projects.map(project => {
            const answer = projectAnswers.find(value => value.projectItemId === project.id);
            return { id: project.id, position: project.position, marks: project.marks.toFixed(2), negativePenalty: '0', kind: 'PROJECT' as const, title: project.projectDraft.title, statement: project.projectDraft.description, inputFormat: null, outputFormat: null, constraints: null, cpuTimeMs: null, wallTimeMs: null, memoryKb: null, options: [] as [], samples: [] as [], languages: [] as [], testCommand: projectTestCommand(project.projectDraft.commands), projectFiles: project.projectDraft.files as Array<{ path: string; role: 'CANDIDATE' | 'VISIBLE_TEST'; content: string; editable: boolean }>, answer: answer ? { revision: answer.revision, optionId: null, codeSubmission: null, projectFiles: answer.submission.files } : { revision: 0, optionId: null, codeSubmission: null, projectFiles: null } };
        });
        return { ...base, questions: [...coding, ...projectQuestions].sort((left, right) => left.position - right.position) };
    }, txOptions);
}
export async function saveAttemptAnswer(user: PublicUser, id: string, itemId: string, input: AnswerInput) {
    return db.$transaction(async (tx) => {
        const { a, inv } = await owned(tx, user, id), now = await databaseNow(tx);
        if (a.state !== 'IN_PROGRESS' || isDue(now, a.deadlineAt)) {
            const closed = await expireAttempt(tx, a, now);
            return { closed: true, attempt: await receipt(tx, closed, now) };
        }
        if (input.kind === 'PROJECT') {
            const project = await tx.projectAssessmentItem.findFirst({
                where: { id: itemId, assessmentVersionId: a.assessmentVersionId },
                select: { id: true, projectDraft: { select: { files: { where: { role: 'CANDIDATE' }, orderBy: { path: 'asc' }, select: { path: true, content: true, editable: true } } } } },
            });
            if (!project) throw new ApiError(400, 'Project does not belong to this attempt.');
            const expectedFiles = project.projectDraft.files;
            if (!expectedFiles.length || input.files.length !== expectedFiles.length) throw new ApiError(400, 'The saved file set does not match the project starter files.');
            const submitted = new Map<string, string>();
            for (const file of input.files) {
                let normalized: string;
                try { normalized = normalizeProjectPath(file.path); } catch { throw new ApiError(400, 'Project file path is invalid.'); }
                if (normalized !== file.path || submitted.has(normalized)) throw new ApiError(400, 'Project file paths must be unique and normalized.');
                submitted.set(normalized, file.content);
            }
            for (const starter of expectedFiles) {
                const content = submitted.get(starter.path);
                if (content === undefined) throw new ApiError(400, 'The saved file set does not match the project starter files.');
                if (!starter.editable && content !== starter.content) throw new ApiError(400, 'Read-only project files cannot be changed.');
            }
            const current = await tx.projectAttemptAnswer.findUnique({ where: { attemptId_projectItemId: { attemptId: id, projectItemId: itemId } }, include: { submission: { include: { files: true } } } });
            const comparable = current ? { optionId: null, codeSubmission: null, projectSubmission: current.submission } : null;
            if (sameAnswer(comparable, input)) return { closed: false, answerRevision: current?.revision ?? 0, attempt: await receipt(tx, a, now) };
            if ((current?.revision ?? 0) !== input.revision) throw new ApiError(409, 'Project files changed in another request or tab. Reload saved files before continuing.');
            if (await tx.projectSubmission.count({ where: { attemptId: id } }) >= MAX_PROJECT_REVISIONS) throw new ApiError(409, 'Saved project revision limit reached. Existing saved files can still be submitted.');
            const revision = (current?.revision ?? 0) + 1;
            const contentHash = projectSubmissionDigest(expectedFiles.map(file => ({ path: file.path, content: submitted.get(file.path)! })));
            const submission = await tx.projectSubmission.create({ data: {
                attemptId: id, projectItemId: project.id, revision, contentHash, createdAt: now,
                files: { create: expectedFiles.map(file => {
                    const content = submitted.get(file.path)!;
                    return { path: file.path, content, sizeBytes: Buffer.byteLength(content, 'utf8'), sha256: createHash('sha256').update(content, 'utf8').digest('hex') };
                }) },
            } });
            const answerData = { submissionId: submission.id, revision };
            const answer = current ? await tx.projectAttemptAnswer.update({ where: { id: current.id }, data: answerData }) : await tx.projectAttemptAnswer.create({ data: { attemptId: id, projectItemId: itemId, ...answerData } });
            const updated = await tx.attempt.update({ where: { id }, data: { revision: { increment: 1 } } });
            return { closed: false, answerRevision: answer.revision, attempt: await receipt(tx, updated, now) };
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
