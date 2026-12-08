import { createHash, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { db } from "../lib/server/db";
import {
  analyzeStaticCode,
  MAX_STATIC_SOURCE_BYTES,
  STATIC_ANALYZER_VERSION,
} from "../lib/analysis/static-metrics";
import { checkConnectionUrl } from "./db-safety.mjs";

const owner = randomUUID();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    stopping = true;
  });

function heartbeat() {
  return writeFile(
    "/tmp/recruitlab-analysis-heartbeat",
    String(Date.now()),
  );
}

async function discover() {
  const rows = await db.gradeQuestion.findMany({
    where: {
      codeSubmissionId: { not: null },
      codeSubmission: { is: { language: { in: ["python", "javascript"] } } },
      codeEvaluation: null,
      job: { kind: "FINAL", state: "COMPLETED" },
    },
    orderBy: { id: "asc" },
    take: 100,
    select: {
      id: true,
      codeSubmission: {
        select: { language: true, sourceCode: true },
      },
    },
  });
  const evaluations = rows.flatMap((row) =>
    row.codeSubmission
      ? [
          {
            gradeQuestionId: row.id,
            language: row.codeSubmission.language,
            sourceDigest: createHash("sha256")
              .update(row.codeSubmission.sourceCode)
              .digest("hex"),
            analyzerVersion: STATIC_ANALYZER_VERSION,
          },
        ]
      : [],
  );
  if (evaluations.length)
    await db.codeEvaluation.createMany({
      data: evaluations,
      skipDuplicates: true,
    });
}

async function claim() {
  await db.codeEvaluation.updateMany({
    where: {
      state: "RUNNING",
      attempts: { gte: 3 },
      leaseUntil: { lt: new Date() },
    },
    data: {
      state: "FAILED",
      errorCode: "WORKER_RETRY_EXHAUSTED",
      leaseOwner: null,
      leaseUntil: null,
    },
  });
  const rows = await db.$queryRaw<{ id: string }[]>`
    UPDATE "CodeEvaluation"
    SET state = 'RUNNING',
        attempts = attempts + 1,
        "leaseOwner" = ${owner},
        "leaseUntil" = clock_timestamp() + interval '60 seconds',
        "updatedAt" = clock_timestamp()
    WHERE id = (
      SELECT id
      FROM "CodeEvaluation"
      WHERE attempts < 3
        AND (
          state = 'PENDING'
          OR (state = 'RUNNING' AND "leaseUntil" < clock_timestamp())
        )
      ORDER BY "createdAt", id
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING id`;
  return rows[0]?.id;
}

async function fail(id: string, errorCode: string) {
  await db.codeEvaluation.updateMany({
    where: { id, state: "RUNNING", leaseOwner: owner },
    data: {
      state: "FAILED",
      errorCode,
      computedAt: null,
      leaseOwner: null,
      leaseUntil: null,
    },
  });
}

async function processEvaluation(id: string) {
  const evaluation = await db.codeEvaluation.findUnique({
    where: { id },
    include: {
      gradeQuestion: {
        select: {
          codeSubmission: { select: { language: true, sourceCode: true } },
          job: { select: { kind: true, state: true } },
        },
      },
    },
  });
  if (
    !evaluation ||
    evaluation.state !== "RUNNING" ||
    evaluation.leaseOwner !== owner
  )
    return;

  const submission = evaluation.gradeQuestion.codeSubmission;
  if (
    evaluation.gradeQuestion.job.kind !== "FINAL" ||
    evaluation.gradeQuestion.job.state !== "COMPLETED" ||
    !submission
  ) {
    await fail(id, "FINAL_SUBMISSION_UNAVAILABLE");
    return;
  }
  if (submission.language !== "python" && submission.language !== "javascript") {
    await fail(id, "LANGUAGE_NOT_ANALYZED");
    return;
  }
  const sourceDigest = createHash("sha256")
    .update(submission.sourceCode)
    .digest("hex");
  if (
    sourceDigest !== evaluation.sourceDigest ||
    submission.language !== evaluation.language
  ) {
    await fail(id, "SOURCE_DIGEST_MISMATCH");
    return;
  }

  try {
    const metrics = analyzeStaticCode(
      submission.language,
      submission.sourceCode,
    );
    await db.codeEvaluation.updateMany({
      where: {
        id,
        state: "RUNNING",
        leaseOwner: owner,
        leaseUntil: { gt: new Date() },
      },
      data: {
        state: "COMPLETED",
        metrics,
        errorCode: null,
        leaseOwner: null,
        leaseUntil: null,
        computedAt: new Date(),
      },
    });
  } catch {
    await fail(
      id,
      Buffer.byteLength(submission.sourceCode, "utf8") >
        MAX_STATIC_SOURCE_BYTES
        ? "SOURCE_LIMIT_EXCEEDED"
        : "STATIC_ANALYSIS_FAILED",
    );
  }
}

async function main() {
  checkConnectionUrl(process.env.DATABASE_URL, "recruitlab_app", "recruitlab");
  console.log(
    "Static analysis worker started; candidate code is parsed, never executed.",
  );
  await heartbeat();
  while (!stopping) {
    try {
      await discover();
      const id = await claim();
      if (id) await processEvaluation(id);
      await heartbeat();
      await sleep(id ? 250 : 2000);
    } catch {
      console.error("Static analysis queue unavailable; private data omitted.");
      await sleep(5000);
    }
  }
}

main()
  .catch(() => {
    console.error(
      "Static analysis worker configuration invalid. Check private database configuration.",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
