// @ts-nocheck
// Trusted LOCAL acceptance fixtures only. No outgoing mail, no admin creation/promotion.
// Source execution is only reference validation through the existing worker, NOT candidate grading.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash, scryptSync } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { checkConnectionUrl, safeErrorCode } from './db-safety.mjs';
async function main() {
    const db = new PrismaClient(), origin = process.env.APP_ORIGIN, base = 'http://127.0.0.1:3000', suffix = randomBytes(8).toString('hex');
    let orgId, assessmentId;
    const userIds = [], invitationIds = [];
    async function request(path, method = 'GET', body, cookie = '') { return fetch(base + path, { method, redirect: 'manual', signal: AbortSignal.timeout(30000), headers: { Origin: origin, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }); }
    async function json(r, status = 200) { assert.equal(r.status, status, `Expected HTTP ${status}; received ${r.status}.`); return r.json(); }
    try {
        checkConnectionUrl(process.env.DATABASE_URL, 'recruitlab_app', 'recruitlab');
        assert.equal(origin, 'http://127.0.0.1:3001');
        const args = process.argv.slice(2);
        assert.ok(args.length === 2 && args[0] === '--admin-email', 'Use --admin-email existing-admin for attributed synthetic fixtures.');
        const admin = await db.user.findUnique({ where: { email: args[1].trim().toLowerCase() }, select: { id: true, status: true, platformRole: true } });
        assert.ok(admin?.status === 'ACTIVE' && admin.platformRole === 'ADMIN', 'Existing active admin required; no admin will be created.');
        orgId = (await db.organization.create({ data: { name: `Synthetic attempts QA ${suffix}`, createdById: admin.id } })).id;
        const salt = randomBytes(16), key = scryptSync(randomBytes(32), salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }), hash = `scrypt$v1$32768$8$3$${salt.toString('hex')}$${key.toString('hex')}`;
        const users = [], cookies = [];
        for (let i = 0; i < 8; i++) {
            const user = await db.user.create({ data: { email: `qa-attempt-${i}-${suffix}@recruitlab.invalid`, name: `Synthetic attempt ${i}`, passwordHash: hash } });
            userIds.push(user.id);
            users.push(user);
            const token = randomBytes(32).toString('base64url');
            await db.authSession.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), sessionVersion: user.sessionVersion, expiresAt: new Date(Date.now() + 3600000) } });
            cookies.push(`rl_session=${token}`);
        }
        await db.membership.create({ data: { organizationId: orgId, userId: users[0].id, grantedById: admin.id } });
        await db.auditLog.create({ data: { actorId: admin.id, organizationId: orgId, action: 'QA_ATTEMPT_FIXTURES_CREATED', entityType: 'Organization', entityId: orgId, details: { candidates: 7, emailsSent: 0 } } });
        console.log('QA: creating synthetic assessment and validating reference code through the existing worker.');
        const created = await json(await request('/api/assessments', 'POST', { organizationId: orgId, title: 'Synthetic timed assessment', jobTitle: 'QA', jobDescription: 'Local attempt lifecycle acceptance test' }, cookies[0]), 201);
        assessmentId = created.assessmentId;
        const versionId = created.id;
        let draft = (await json(await request(`/api/assessment-versions/${versionId}`, 'GET', undefined, cookies[0]))).draft;
        draft = (await json(await request(`/api/assessment-versions/${versionId}`, 'PATCH', { revision: draft.revision, settings: { ...draft.settings, targetMarks: '20', durationMinutes: 30, supportedLanguages: ['python'] } }, cookies[0]))).draft;
        const mcq = { kind: 'MCQ', title: 'MCQ', statement: 'Choose A', topic: 'Basics', difficulty: 'EASY', marks: '10', negativePenalty: '0', explanation: 'PRIVATE_ATTEMPT_EXPLANATION', options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: false }] };
        const coding = { kind: 'CODING', title: 'Pair total', statement: 'Read two integers and print their sum.', topic: 'Basics', difficulty: 'EASY', marks: '10', negativePenalty: '0', inputFormat: 'Two integers', outputFormat: 'One integer', constraints: 'Values -1000 to 1000', cpuTimeMs: 2000, wallTimeMs: 5000, memoryKb: 128000, languages: [{ language: 'python', executionMode: 'SCRIPT', starterCode: '# Read stdin', testHarnessCode: '', referenceSolution: '# PRIVATE_ATTEMPT_REFERENCE\nimport sys\nprint(sum(map(int,sys.stdin.read().split())))' }], tests: [{ visibility: 'SAMPLE', input: '3 7\n', expectedOutput: '10\n', explanation: 'Sample sum', weight: 0 }, { visibility: 'HIDDEN', input: '808 909\n', expectedOutput: '1717\n', explanation: '', weight: 1 }] };
        for (const question of [mcq, coding])
            draft = (await json(await request(`/api/assessment-versions/${versionId}/questions`, 'POST', { revision: draft.revision, question }, cookies[0]), 201)).draft;
        async function publish(version, draft) { await json(await request(`/api/assessment-versions/${version}/validation`, 'POST', { revision: draft.revision }, cookies[0]), 202); const end = Date.now() + 240000; let ready = false; while (Date.now() < end) {
            const s = await json(await request(`/api/assessment-versions/${version}/validation`, 'GET', undefined, cookies[0]));
            if (s.run?.state === 'PASSED') {
                ready = true;
                break;
            }
            if (['FAILED', 'UNAVAILABLE', 'STALE'].includes(s.run?.state))
                throw Error('Reference validation unavailable/failed; check validation worker, VM and SSH tunnel.');
            await new Promise(r => setTimeout(r, 1500));
        } assert.ok(ready, 'Validation timed out; do not bypass publication guards.'); await json(await request(`/api/assessment-versions/${version}/publish`, 'POST', { revision: draft.revision }, cookies[0])); }
        await publish(versionId, draft);
        async function assignment(version, index) { const row = await db.invitation.create({ data: { assessmentVersionId: version, invitedById: users[0].id, candidateId: users[index].id, email: users[index].email, state: 'ACCEPTED', acceptedAt: new Date(), expiresAt: new Date(Date.now() + 3600000), tokenHash: randomBytes(32).toString('hex') } }); invitationIds.push(row.id); return row.id; }
        const invitations = [];
        for (let i = 1; i <= 7; i++)
            invitations.push(await assignment(versionId, i));
        for (let i = 0; i < 7; i++)
            assert.equal((await json(await request(`/api/candidate/assignments/${invitations[i]}/attempt`, 'GET', undefined, cookies[i + 1]))).attempt, null);
        const scoped = await json(await request(`/api/candidate/assignments/${invitations[0]}`, 'GET', undefined, cookies[1]));
        assert.equal('questions' in scoped, false);
        await json(await request(`/api/candidate/assignments/${invitations[0]}/attempt`, 'POST', { deadlineAt: '2099-01-01' }, cookies[1]), 400);
        console.log('QA: starting seven candidate attempts concurrently; checking duplicate starts and isolation.');
        const starts = await Promise.all(invitations.map((inv, i) => request(`/api/candidate/assignments/${inv}/attempt`, 'POST', {}, cookies[i + 1]).then(r => json(r))));
        const first = starts[0].attempt.id, path = `/api/candidate/attempts/${first}`;
        const duplicates = await Promise.all([1, 2].map(() => request(`/api/candidate/assignments/${invitations[0]}/attempt`, 'POST', {}, cookies[1]).then(r => json(r))));
        assert.ok(duplicates.every(d => d.attempt.id === first));
        assert.equal(await db.attempt.count({ where: { assessmentVersionId: versionId } }), 7);
        await json(await request(path, 'GET', undefined, cookies[2]), 404);
        await json(await request(`${path}/submit`, 'POST', {revision:0}, cookies[2]),404);
        await json(await request(path, 'GET', undefined, cookies[0]), 404);
        let detail = await json(await request(path, 'GET', undefined, cookies[1]));
        for (const secret of ['PRIVATE_ATTEMPT_EXPLANATION', 'PRIVATE_ATTEMPT_REFERENCE', '808 909', '1717', 'isCorrect', 'referenceSolution', 'tokenHash'])
            assert.equal(JSON.stringify(detail).includes(secret), false);
        const m = detail.questions.find(q => q.kind === 'MCQ'), c = detail.questions.find(q => q.kind === 'CODING');
        const saved = await Promise.all([request(`${path}/answers/${m.id}`, 'PUT', { kind: 'MCQ', revision: 0, optionId: m.options[0].id }, cookies[1]).then(r => json(r)), request(`${path}/answers/${c.id}`, 'PUT', { kind: 'CODING', revision: 0, language: 'python', sourceCode: 'print(1)' }, cookies[1]).then(r => json(r))]);
        await json(await request(`${path}/answers/${c.id}`, 'PUT', { kind: 'CODING', revision: 0, language: 'javascript', sourceCode: 'x' }, cookies[1]), 400);
        await json(await request(`${path}/answers/${c.id}`, 'PUT', { kind: 'CODING', revision: 1, language: 'python', sourceCode: 'print(2)' }, cookies[1]));
        await json(await request(`${path}/answers/${c.id}`, 'PUT', { kind: 'CODING', revision: 1, language: 'python', sourceCode: 'print(2)' }, cookies[1]));
        assert.equal(await db.codeSubmission.count({ where: { attemptId: first } }), 2);
        await json(await request(`${path}/answers/${c.id}`, 'PUT', { kind: 'CODING', revision: 1, language: 'python', sourceCode: 'print(3)' }, cookies[1]), 409);
        await json(await request(`${path}/answers/${m.id}`, 'PUT', { kind: 'MCQ', revision: 1, optionId: randomUUID() }, cookies[1]), 400);
        const conflict = await Promise.all([request(`${path}/answers/${m.id}`, 'PUT', { kind: 'MCQ', revision: 1, optionId: m.options[1].id }, cookies[1]), request(`${path}/answers/${m.id}`, 'PUT', { kind: 'MCQ', revision: 1, optionId: null }, cookies[1])]);
        assert.deepEqual(conflict.map(r => r.status).sort(), [200, 409]);
        console.log('QA: saving seven candidates concurrently using their own answer revisions.');
        const parallelViews = await Promise.all(starts.map((v,i)=>request(`/api/candidate/attempts/${v.attempt.id}`,'GET',undefined,cookies[i+1]).then(r=>json(r))));
        await Promise.all(parallelViews.map((view,i)=>{const question=view.questions.find(q=>q.kind==='MCQ');const option=question.options.find(o=>o.id!==question.answer.optionId);return request(`/api/candidate/attempts/${starts[i].attempt.id}/answers/${question.id}`,'PUT',{kind:'MCQ',revision:question.answer.revision,optionId:option.id},cookies[i+1]).then(r=>json(r));}));
        detail = await json(await request(path, 'GET', undefined, cookies[1]));
        assert.equal(detail.questions.find(q => q.kind === 'CODING').answer.codeSubmission.sourceCode, 'print(2)');
        assert.equal(detail.attempt.answeredCount >= 1, true);
        await json(await request(`${path}/submit`, 'POST', { revision: 0 }, cookies[1]), 409);
        const receipts = await Promise.all([1, 2].map(() => request(`${path}/submit`, 'POST', { revision: detail.attempt.revision }, cookies[1]).then(r => json(r))));
        assert.ok(receipts.every(r => r.attempt.state === 'SUBMITTED'));
        assert.equal(receipts[0].attempt.finalizedAt, receipts[1].attempt.finalizedAt);
        assert.equal((await json(await request(path, 'GET', undefined, cookies[1]))).questions.length, 0);
        assert.equal((await request(`${path}/answers/${c.id}`, 'PUT', { kind: 'CODING', revision: 2, language: 'python', sourceCode: 'late' }, cookies[1])).status, 409);
        const latest = await db.attemptAnswer.findUnique({ where: { attemptId_itemId: { attemptId: first, itemId: c.id } } });
        await assert.rejects(() => db.codeSubmission.update({ where: { id: latest.codeSubmissionId }, data: { sourceCode: 'tampered' } }));
        await assert.rejects(() => db.attemptAnswer.update({ where: { id: latest.id }, data: { revision: { increment: 1 }, codeSubmissionId: null } }));
        await assert.rejects(() => db.attempt.update({ where: { id: first }, data: { state: 'IN_PROGRESS', finalizedAt: null, revision: { increment: 1 } } }));
        // Revoke an active synthetic assignment: current candidate loses further API access.
        await json(await request(`/api/assessment-versions/${versionId}/invitations/${invitations[1]}/revoke`, 'POST', {}, cookies[0]));
        await json(await request(`/api/candidate/attempts/${starts[1].attempt.id}`, 'GET', undefined, cookies[2]), 404);
        console.log('QA: manual submission/history checks passed. Preparing a short closing-window expiry test.');
        const clone = await json(await request(`/api/assessment-versions/${versionId}/new-draft`, 'POST', { revision: draft.revision }, cookies[0]));
        let next = (await json(await request(`/api/assessment-versions/${clone.id}`, 'GET', undefined, cookies[0]))).draft;
        next = (await json(await request(`/api/assessment-versions/${clone.id}`, 'PATCH', { revision: next.revision, settings: { ...next.settings, closesAt: new Date(Date.now() + 90000).toISOString() } }, cookies[0]))).draft;
        await publish(clone.id, next);
        const expInv = await assignment(clone.id, 1), exp = (await json(await request(`/api/candidate/assignments/${expInv}/attempt`, 'POST', {}, cookies[1]))).attempt, ep = `/api/candidate/attempts/${exp.id}`;
        assert.equal(exp.deadlineAt, new Date(next.settings.closesAt).toISOString());
        const eq = (await json(await request(ep, 'GET', undefined, cookies[1]))).questions.find(q => q.kind === 'MCQ');
        await json(await request(`${ep}/answers/${eq.id}`, 'PUT', { kind: 'MCQ', revision: 0, optionId: eq.options[0].id }, cookies[1]));
        console.log('QA: waiting up to 90 seconds for server deadline and attempt worker. Please do not interrupt.');
        await new Promise(r => setTimeout(r, Math.max(0, Date.parse(exp.deadlineAt) - Date.now() + 1500)));
        const workerEnd = Date.now() + 15000;
        let expired;
        while (Date.now() < workerEnd) {
            expired = await db.attempt.findUnique({ where: { id: exp.id } });
            if (expired.state === 'EXPIRED')
                break;
            await new Promise(r => setTimeout(r, 1000));
        }
        assert.equal(expired.state, 'EXPIRED', 'Start the attempt worker; browser requests must not be required for expiry.');
        assert.equal(expired.finalizedAt.toISOString(), exp.deadlineAt);
        const late = await request(`${ep}/answers/${eq.id}`, 'PUT', { kind: 'MCQ', revision: 1, optionId: null }, cookies[1]);
        assert.equal(late.status, 409);
        assert.equal((await json(await request(`${ep}/submit`, 'POST', { revision: 1 }, cookies[1]))).attempt.state, 'EXPIRED');
        assert.equal((await db.attemptAnswer.findUnique({ where: { attemptId_itemId: { attemptId: exp.id, itemId: eq.id } } })).optionId, eq.options[0].id);
        const windowClone = await json(await request(`/api/assessment-versions/${versionId}/new-draft`, 'POST', { revision: draft.revision }, cookies[0]));
        let wd = (await json(await request(`/api/assessment-versions/${windowClone.id}`, 'GET', undefined, cookies[0]))).draft;
        wd = (await json(await request(`/api/assessment-versions/${windowClone.id}`, 'PATCH', { revision: wd.revision, settings: { ...wd.settings, opensAt: new Date(Date.now() + 600000).toISOString(), closesAt: new Date(Date.now() + 1200000).toISOString() } }, cookies[0]))).draft;
        await publish(windowClone.id, wd);
        const wi = await assignment(windowClone.id, 1);
        await json(await request(`/api/candidate/assignments/${wi}/attempt`, 'POST', {}, cookies[1]), 409);
        console.log('PASS: seven concurrent starts/saves, one-attempt limits, recipient isolation, safe question delivery, MCQ/code saves, refresh reads, lost-ack retry, revision conflicts, preserved code history, immutable final submission, revocation, availability and worker-only deadline expiry. No candidate grading was performed.');
    }
    catch (e) {
        console.error(`Attempt smoke test failed. Code: ${safeErrorCode(e)}.`);
        if (e instanceof assert.AssertionError || e?.constructor === Error)
            console.error(e.message);
        process.exitCode = 1;
    }
    finally {
        try {
            if (invitationIds.length)
                await db.invitation.updateMany({ where: { id: { in: invitationIds } }, data: { state: 'REVOKED', revokedAt: new Date() } });
            if (assessmentId)
                await db.assessment.update({ where: { id: assessmentId }, data: { archivedAt: new Date() } });
            if (userIds.length) {
                await db.authSession.updateMany({ where: { userId: { in: userIds } }, data: { revokedAt: new Date() } });
                await db.membership.updateMany({ where: { userId: { in: userIds } }, data: { revokedAt: new Date() } });
                await db.user.updateMany({ where: { id: { in: userIds } }, data: { status: 'DISABLED', sessionVersion: { increment: 1 } } });
            }
            if (orgId)
                await db.organization.update({ where: { id: orgId }, data: { status: 'DISABLED' } });
            if (userIds.length)
                console.log('Synthetic fixtures archived/disabled; history retained. No real account or assessment modified. No emails sent.');
        }
        catch {
            console.error('Synthetic fixture cleanup needs review.');
            process.exitCode = 1;
        }
        await db.$disconnect();
    }
}
main().catch(() => { console.error('Attempt QA startup failed; private details omitted.'); process.exitCode = 1; });
