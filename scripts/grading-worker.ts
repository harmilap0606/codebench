import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import type { Prisma } from "@prisma/client";
import { db } from "../lib/server/db";
import { checkConnectionUrl } from "./db-safety.mjs";
import { createGrade, jobInclude } from "../lib/server/attempt-grading";
import {
  createReferenceExecution,
  pollCandidateExecution,
} from "../lib/server/judge";
import { outcome, executionProfile, sameProfile } from "../lib/validation/core";
import {
  codingMarks,
  totalMarks,
  blankCode,
  GRADING_POLICY,
} from "../lib/grading/core";
import { executionForTest } from "../lib/grading/source";
const owner = randomUUID(),
  sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const workerJobInclude = {
  ...jobInclude,
  questions: {
    ...jobInclude.questions,
    include: {
      ...jobInclude.questions.include,
      item: {
        include: {
          questionVersion: { include: { languages: true } },
        },
      },
    },
  },
} satisfies Prisma.GradeJobInclude;
let stop = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stop = true;
  });
const heartbeat = setInterval(
  () =>
    void writeFile(
      "/tmp/recruitlab-grading-heartbeat",
      String(Date.now()),
    ).catch(() => {}),
  5000,
);
async function discover() {
  const rows = await db.attempt.findMany({
    where: {
      state: { in: ["SUBMITTED", "EXPIRED"] },
      gradeJobs: { none: { kind: "FINAL" } },
      candidate: { status: "ACTIVE" },
      invitation: { state: "ACCEPTED" },
      assessmentVersion: {
        assessment: { archivedAt: null, organization: { status: "ACTIVE" } },
      },
    },
    orderBy: { finalizedAt: "asc" },
    take: 10,
    select: { id: true, invitationId: true },
  });
  for (const a of rows)
    await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Invitation" WHERE id=${a.invitationId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "Attempt" WHERE id=${a.id}::uuid FOR UPDATE`;
        await createGrade(tx, a.id, "FINAL");
      },
      { timeout: 15000 },
    );
}
async function claim() {
  const rows = await db.$queryRaw<
    { id: string }[]
  >`UPDATE "GradeJob" SET state='RUNNING',"leaseOwner"=${owner},"leaseUntil"=clock_timestamp()+interval '120 seconds',"updatedAt"=clock_timestamp() WHERE id=(SELECT id FROM "GradeJob" WHERE (state='QUEUED' AND "nextAttemptAt"<=clock_timestamp()) OR (state='RUNNING' AND "leaseUntil"<clock_timestamp()) ORDER BY CASE WHEN EXISTS(SELECT 1 FROM "GradeQuestion" q JOIN "GradeCase" c ON c."questionId"=q.id WHERE q."jobId"="GradeJob".id AND c.state='RUNNING' AND c."judgeToken" IS NOT NULL) THEN 0 ELSE 1 END, "updatedAt" ASC FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id`;
  return rows[0]?.id;
}
// All mutations follow Invitation -> Attempt -> Job; no external calls while locks are held.
async function locked<T>(
  id: string,
  fn: (
    tx: Prisma.TransactionClient,
    job: Awaited<ReturnType<typeof load>>,
  ) => Promise<T>,
) {
  const ident = await db.gradeJob.findUniqueOrThrow({
    where: { id },
    include: { attempt: { select: { id: true, invitationId: true } } },
  });
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Invitation" WHERE id=${ident.attempt.invitationId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Attempt" WHERE id=${ident.attemptId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "GradeJob" WHERE id=${id}::uuid FOR UPDATE`;
      const j = await load(tx, id);
      const [{ now }] = await tx.$queryRaw<
        { now: Date }[]
      >`SELECT clock_timestamp() AS now`;
      if (
        j.state !== "RUNNING" ||
        j.leaseOwner !== owner ||
        !j.leaseUntil ||
        j.leaseUntil <= now
      )
        return null;
      const a = j.attempt,
        v = a.assessmentVersion;
      if (
        a.candidate.status !== "ACTIVE" ||
        a.candidate.email !== a.invitation.email ||
        a.invitation.candidateId !== a.candidateId ||
        a.invitation.state !== "ACCEPTED" ||
        v.assessment.archivedAt ||
        v.assessment.organization.status !== "ACTIVE" ||
        (j.kind === "SAMPLE" &&
          (a.state !== "IN_PROGRESS" || a.deadlineAt <= now))
      ) {
        await tx.gradeJob.update({
          where: { id },
          data: {
            state: "CANCELLED",
            errorCode: "ACCESS_OR_ATTEMPT_CLOSED",
            leaseOwner: null,
            leaseUntil: null,
            finishedAt: new Date(),
          },
        });
        return null;
      }
      return fn(tx, j);
    },
    { timeout: 15000, maxWait: 10000 },
  );
}
function load(tx: Prisma.TransactionClient, id: string) {
  return tx.gradeJob.findUniqueOrThrow({
    where: { id },
    include: {
      ...workerJobInclude,
      attempt: {
        include: {
          candidate: true,
          invitation: true,
          assessmentVersion: {
            include: { assessment: { include: { organization: true } } },
          },
        },
      },
    },
  });
}
async function fail(id: string, code: string) {
  await locked(id, async (tx, j) => {
    const failures = j.attempts + 1;
    await tx.gradeJob.update({
      where: { id },
      data: {
        state: failures < 3 ? "QUEUED" : "UNAVAILABLE",
        attempts: failures,
        nextAttemptAt: new Date(Date.now() + failures * 10000),
        leaseOwner: null,
        leaseUntil: null,
        errorCode: code,
        finishedAt: failures < 3 ? null : new Date(),
      },
    });
  });
}
async function step(id: string) {
  const task = await locked(id, async (tx, j) => {
    let profile;
    try {
      profile = executionProfile();
    } catch {
      throw Error("EXECUTION_CONFIGURATION");
    }
    if (
      j.policyVersion !== GRADING_POLICY ||
      !sameProfile(j.executionProfile, profile)
    )
      throw Error("EXECUTION_PROFILE_CHANGED");
    // A retry replaces only unavailable evidence; deterministic outcomes survive a provider outage.
    await tx.gradeCase.updateMany({
      where: { question: { jobId: id }, state: "UNAVAILABLE" },
      data: {
        state: "PENDING",
        judgeToken: null,
        submittedAt: null,
        statusId: null,
        verdict: null,
        time: null,
        memory: null,
        actualOutput: null,
        diagnostic: null,
      },
    });
    j = await load(tx, id);
    const q = j.questions.find((q) =>
      q.cases.some((c) =>
        ["PENDING", "RUNNING", "UNAVAILABLE"].includes(c.state),
      ),
    );
    if (!q) {
      if (j.kind === "FINAL") {
        for (const g of j.questions) {
          if (
            g.item.questionVersion.kind === "CODING" &&
            !blankCode(g.codeSubmission?.sourceCode)
          ) {
            const score = codingMarks(
              g.maximumMarks.toFixed(2),
              g.cases.map((c) => ({
                state: c.state,
                weight: c.testCase.weight,
              })),
            );
            if (score === null) throw Error("INCOMPLETE_EVIDENCE");
            await tx.gradeQuestion.update({
              where: { id: g.id },
              data: {
                earnedMarks: score,
                verdict: g.cases.every((c) => c.state === "PASSED")
                  ? "ACCEPTED"
                  : "PARTIAL_OR_INCORRECT",
              },
            });
          }
        }
        const scores = await tx.gradeQuestion.findMany({
            where: { jobId: id },
          }),
          total = totalMarks(
            scores.map((q) => q.earnedMarks?.toFixed(2) ?? null),
          );
        if (total === null) throw Error("INCOMPLETE_EVIDENCE");
        await tx.gradeJob.update({
          where: { id },
          data: {
            state: "COMPLETED",
            totalMarks: total,
            errorCode: null,
            finishedAt: new Date(),
            leaseOwner: null,
            leaseUntil: null,
          },
        });
      } else
        await tx.gradeJob.update({
          where: { id },
          data: {
            state: "COMPLETED",
            errorCode: null,
            finishedAt: new Date(),
            leaseOwner: null,
            leaseUntil: null,
          },
        });
      await tx.auditLog.create({
        data: {
          action: "GRADING_COMPLETED",
          entityType: "GradeJob",
          entityId: id,
          details: { kind: j.kind, policy: GRADING_POLICY },
        },
      });
      return null;
    }
    const c = q.cases.find((c) =>
      ["PENDING", "RUNNING", "UNAVAILABLE"].includes(c.state),
    )!;
    await tx.gradeJob.update({
      where: { id },
      data: { leaseUntil: new Date(Date.now() + 120000) },
    });
    return { kind: j.kind, question: q, case: c, profile };
  });
  if (!task) return;
  const { question: q, case: c, profile } = task;
  let token = c.judgeToken;
  if (!token) {
    const source = q.codeSubmission;
    if (!source) throw Error("MISSING_FINAL_SOURCE");
    const language = q.item.questionVersion.languages.find(
      (item) => item.language === source.language,
    );
    if (!language) throw Error("MISSING_QUESTION_LANGUAGE");
    const languageId = profile.languageIds[source.language];
    if (!languageId) throw Error("LANGUAGE_NOT_CONFIGURED");
    const execution = executionForTest(
      source.sourceCode,
      language.executionMode,
      language.testHarnessCode,
      c.testCase.input,
    );
    token = await createReferenceExecution({
      languageId,
      ...execution,
      cpuTimeMs: q.item.questionVersion.cpuTimeMs!,
      wallTimeMs: q.item.questionVersion.wallTimeMs!,
      memoryKb: q.item.questionVersion.memoryKb!,
    });
    const kept = await locked(id, async (tx) =>
      tx.gradeCase.update({
        where: { id: c.id },
        data: { state: "RUNNING", judgeToken: token, submittedAt: new Date() },
      }),
    );
    if (!kept) return;
  }
  if (c.submittedAt && Date.now() - c.submittedAt.getTime() > 90000) {
    await locked(id, (tx) =>
      tx.gradeCase.update({
        where: { id: c.id },
        data: { state: "UNAVAILABLE", verdict: "PROVIDER_RESULT_TIMEOUT" },
      }),
    );
    throw Error("PROVIDER_RESULT_TIMEOUT");
  }
  const result = await pollCandidateExecution(token),
    verdict = outcome(
      result.status.id,
      result.stdout,
      c.testCase.expectedOutput,
    );
  if (verdict.state === "RUNNING") {
    await sleep(1000);
  } else {
    await locked(id, async (tx) =>
      tx.gradeCase.update({
        where: { id: c.id },
        data: {
          state: verdict.state,
          statusId: result.status.id,
          verdict: verdict.verdict,
          time: result.time,
          memory: result.memory,
          ...(task.kind === "SAMPLE"
            ? {
                actualOutput: result.stdout.slice(0, 8000),
                diagnostic: result.diagnostic,
              }
            : {}),
        },
      }),
    );
    if (verdict.state === "UNAVAILABLE")
      throw Error("EXECUTION_INFRASTRUCTURE_ERROR");
  }
  // The claim prioritizes an existing provider receipt until that case resolves.
  // Between resolved cases, oldest updated jobs receive the next turn.
  await locked(id, async (tx) =>
    tx.gradeJob.update({
      where: { id },
      data: {
        state: "QUEUED",
        leaseOwner: null,
        leaseUntil: null,
        nextAttemptAt: new Date(),
      },
    }),
  );
}
async function main() {
  checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_app", "recruitlab");
  console.log(
    "Grading worker started; bounded candidate execution, hidden weighted grading and retryable infrastructure failures.",
  );
  await writeFile("/tmp/recruitlab-grading-heartbeat", String(Date.now()));
  let lastDiscovery = 0;
  while (!stop) {
    if (Date.now() - lastDiscovery > 10000) {
      try {
        await discover();
      } catch {
        console.error(
          "Final grading discovery paused; check database and execution configuration.",
        );
      }
      lastDiscovery = Date.now();
    }
    let id: string | undefined;
    try {
      id = await claim();
      if (id) await step(id);
      else await sleep(1000);
    } catch (e) {
      if (id) {
        try {
          await fail(
            id,
            e instanceof Error && /^[A-Z_]+$/.test(e.message)
              ? e.message
              : "EXECUTION_SERVICE_UNAVAILABLE",
          );
        } catch {
          console.error(
            "Grading lease update unavailable; durable lease will recover.",
          );
        }
      } else {
        console.error("Grading queue unavailable; retrying.");
        await sleep(3000);
      }
    }
  }
}
main()
  .catch(() => {
    console.error(
      "Grading worker stopped unexpectedly. No infrastructure failure is scored as an incorrect answer.",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    clearInterval(heartbeat);
    await db.$disconnect();
  });
