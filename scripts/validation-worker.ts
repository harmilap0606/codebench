// Separate trusted process. Candidate/reference code ONLY executes in Judge0.
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { Prisma, PrismaClient } from "@prisma/client";
import { createReferenceExecution, pollReferenceExecution } from "../lib/server/judge";
import { executionProfile, sameProfile, POLICY, outcome, validationCompletion, validationTasks } from "../lib/validation/core";
import type { DraftDTO } from "../lib/authoring/types";
import { checkConnectionUrl } from "./db-safety.mjs";
import { executionForTest } from "../lib/grading/source";
const db = new PrismaClient(), owner = randomUUID();
let stopping = false;
for (const s of ["SIGTERM", "SIGINT"] as const)
    process.on(s, () => { stopping = true; });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
function heartbeat() { writeFileSync("/tmp/recruitlab-validation-heartbeat", String(Date.now())); }
async function claim() {
    const rows = await db.$queryRaw<{
        id: string;
    }[]> `UPDATE "AssessmentValidation" SET state='RUNNING',"leaseOwner"=${owner},"leaseUntil"=now()+interval '120 seconds',"updatedAt"=now() WHERE id=(SELECT id FROM "AssessmentValidation" WHERE state IN ('QUEUED','RUNNING') AND ("leaseUntil" IS NULL OR "leaseUntil"<now()) ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id`;
    return rows[0]?.id;
}
async function step(id: string) {
    const run = await db.assessmentValidation.findUnique({ where: { id }, include: { assessmentVersion: { include: { assessment: { include: { organization: true } } } } } });
    if (!run || run.state !== "RUNNING" || run.leaseOwner !== owner)
        return false;
    const snapshot = run.snapshot as unknown as DraftDTO;
    // Always lock version before run, matching authoring/publishing lock order.
    async function commit(work: (tx: Prisma.TransactionClient) => Promise<void>) {
        return db.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT id FROM "AssessmentVersion" WHERE id=${run!.assessmentVersionId}::uuid FOR UPDATE`;
            const v = await tx.assessmentVersion.findUnique({ where: { id: run!.assessmentVersionId }, include: { assessment: { include: { organization: true } } } });
            const requestor = await tx.user.findUnique({ where: { id: run!.requestedById }, select: { id: true, status: true, platformRole: true } });
            const membership = v && requestor ? await tx.membership.findUnique({ where: { organizationId_userId: { organizationId: v.assessment.organizationId, userId: requestor.id } } }) : null;
            const scope = v && v.state === "DRAFT" && v.revision === run!.revision && !v.assessment.archivedAt && v.assessment.organization.status === "ACTIVE" && requestor?.status === "ACTIVE" && (requestor.platformRole === "ADMIN" || (v.assessment.ownerId === requestor.id && membership && !membership.revokedAt));
            const owned = await tx.assessmentValidation.updateMany({ where: { id, state: "RUNNING", leaseOwner: owner, leaseUntil: { gt: new Date() } }, data: { leaseUntil: new Date(Date.now() + 120000) } });
            if (!owned.count)
                return false;
            if (!scope) {
                await tx.assessmentValidation.update({ where: { id }, data: { state: "STALE", leaseOwner: null, leaseUntil: null, finishedAt: new Date() } });
                return false;
            }
            await work(tx);
            return true;
        });
    }
    const finish = async (state: "PASSED" | "FAILED" | "UNAVAILABLE", issues: string[]) => commit(async (tx) => {
        await tx.assessmentValidation.update({ where: { id }, data: { state, issues, leaseOwner: null, leaseUntil: null, finishedAt: new Date() } });
        await tx.auditLog.create({ data: { actorId: run.requestedById, organizationId: run.assessmentVersion.assessment.organizationId, action: "ASSESSMENT_VALIDATION_FINISHED", entityType: "AssessmentValidation", entityId: id, details: { state, revision: run.revision } } });
    });
    // Extend/check eligibility BEFORE an external call. Never submit a stale revision.
    if (!await commit(async () => { }))
        return false;
    let unconfiguredLanguage: string | undefined;
    try {
        if (run.policyVersion !== POLICY || !sameProfile(run.executionProfile, executionProfile())) {
            await finish("UNAVAILABLE", ["Worker execution settings differ from the queued validation. Restore matching settings or save a new draft revision."]);
            return false;
        }
        const persisted = await db.validationCase.findMany({ where: { validationId: id }, select: { state: true } });
        if (persisted.length !== validationTasks(snapshot).length) {
            await finish("UNAVAILABLE", ["Validation task evidence is incomplete; request an operator review."]);
            return false;
        }
        const completion = validationCompletion(persisted.map(c => c.state));
        if (completion !== "RUNNING") {
            await finish(completion, completion === "UNAVAILABLE" ? ["An unavailable execution was recovered after interruption. Restore service and retry validation."] : completion === "FAILED" ? ["One or more reference executions failed. Review the question, reference solution and expected outputs."] : []);
            return false;
        }
        const task = await db.validationCase.findFirst({ where: { validationId: id, state: { in: ["PENDING", "RUNNING"] } }, orderBy: { ordinal: "asc" } });
        if (!task) {
            await finish("UNAVAILABLE", ["Validation task state changed unexpectedly. Retry after review."]);
            return false;
        }
        const item = snapshot.items.find(i => i.id === task.itemId), q = item?.question;
        if (!q || q.kind !== "CODING")
            throw new Error("Invalid private validation snapshot");
        const language = q.languages.find(l => l.language === task.language), test = q.tests[task.testPosition - 1];
        if (!language || !test)
            throw new Error("Invalid private task");
        if (!task.judgeToken) {
            const p = executionProfile();
            const languageId = p.languageIds[task.language];
            if (!languageId) {
                unconfiguredLanguage = task.language;
                throw new Error("LANGUAGE_NOT_CONFIGURED");
            }
            const execution = executionForTest(language.referenceSolution, language.executionMode, language.testHarnessCode, test.input);
            const token = await createReferenceExecution({ languageId, ...execution, cpuTimeMs: q.cpuTimeMs, wallTimeMs: q.wallTimeMs, memoryKb: q.memoryKb });
            await commit(async (tx) => { await tx.validationCase.update({ where: { id: task.id }, data: { state: "RUNNING", judgeToken: token, submittedAt: new Date(), verdict: "PENDING" } }); });
            return true;
        }
        if (!task.submittedAt || Date.now() - task.submittedAt.getTime() > 90000) {
            await commit(async (tx) => { await tx.validationCase.update({ where: { id: task.id }, data: { state: "UNAVAILABLE", verdict: "PROVIDER_RESULT_TIMEOUT" } }); });
            await finish("UNAVAILABLE", ["Judge0 did not finish within the provider polling window. No reference failure was assigned; retry validation."]);
            return false;
        }
        const result = await pollReferenceExecution(task.judgeToken), verdict = outcome(result.status.id, result.stdout, test.expectedOutput);
        if (verdict.state !== "RUNNING")
            await commit(async (tx) => { await tx.validationCase.update({ where: { id: task.id }, data: { ...verdict, statusId: result.status.id, time: result.time ?? null, memory: result.memory ?? null } }); });
        if (verdict.state === "UNAVAILABLE") {
            await finish("UNAVAILABLE", ["Judge0 reported an infrastructure/configuration error. No reference failure was assigned; retry after recovery."]);
            return false;
        }
        return true;
    }
    catch (error) {
        // Never log provider bodies, URLs with credentials, hidden fixtures or source.
        const issues = error instanceof Error && error.message === "LANGUAGE_NOT_CONFIGURED" && unconfiguredLanguage
            ? [`Configure the Judge0 language ID for ${unconfiguredLanguage} before validating this assessment.`]
            : ["Execution service unavailable or returned an invalid response. Restore service and retry validation."];
        await finish("UNAVAILABLE", issues);
        return false;
    }
}
async function main() {
    checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_app", "recruitlab");
    executionProfile();
    console.log("Validation worker started; bounded sequential reference execution enabled.");
    while (!stopping) {
        try {
            const id = await claim();
            heartbeat();
            if (id) {
                while (!stopping && await step(id)) {
                    heartbeat();
                    await sleep(1000);
                }
                heartbeat();
            }
            else
                await sleep(2000);
        }
        catch {
            console.error("Validation worker operation unavailable; retrying without exposing private data.");
            await sleep(5000);
        }
    }
}
main().catch(() => { console.error("Validation worker configuration invalid. Check private database/Judge0 settings."); process.exitCode = 1; }).finally(async () => { await db.$disconnect(); });
