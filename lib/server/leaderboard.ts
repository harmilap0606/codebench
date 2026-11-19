import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { DEFAULT_RUBRIC, scoreLeaderboard } from "@/lib/leaderboard/core";
import { canViewLeaderboard } from "@/lib/leaderboard/access";
import type { StaticCodeMetrics } from "@/lib/analysis/static-metrics";
import type { PublicUser } from "@/lib/auth/contracts";
import { db } from "./db";
import { ApiError } from "./http";

type Tx = Prisma.TransactionClient;

function readStaticMetrics(value: Prisma.JsonValue | null): StaticCodeMetrics | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const keys = [
    "sourceLineCount",
    "codeLineCount",
    "functionCount",
    "maximumFunctionLines",
    "maximumControlNesting",
    "repeatedStatementCount",
    "singleCharacterIdentifierCount",
    "parseErrorCount",
  ] as const;
  const metrics = Object.fromEntries(
    keys.map((key) => [key, value[key]]),
  );
  if (
    keys.some(
      (key) =>
        typeof metrics[key] !== "number" ||
        !Number.isSafeInteger(metrics[key]) ||
        metrics[key] < 0,
    )
  )
    return null;
  return metrics as StaticCodeMetrics;
}

async function lockVersion(tx: Tx, versionId: string) {
  await tx.$queryRaw(
    Prisma.sql`SELECT "id" FROM "AssessmentVersion" WHERE "id" = ${versionId}::uuid FOR UPDATE`,
  );
}

async function loadVersion(tx: Tx, user: PublicUser, versionId: string) {
  const version = await tx.assessmentVersion.findFirst({
    where: {
      id: versionId,
      state: "PUBLISHED",
      assessment: { archivedAt: null, organization: { status: "ACTIVE" } },
    },
    select: {
      id: true,
      title: true,
      assessment: { select: { organizationId: true } },
    },
  });
  if (!version) throw new ApiError(404, "Leaderboard not found.");
  const membership = await tx.membership.findUnique({
    where: {
      organizationId_userId: {
        organizationId: version.assessment.organizationId,
        userId: user.id,
      },
    },
    select: { revokedAt: true },
  });
  if (!canViewLeaderboard(user.platformRole, membership)) {
    if (user.platformRole === "ADMIN")
      throw new ApiError(403, "Recruiter access required.");
    throw new ApiError(404, "Leaderboard not found.");
  }
  return version;
}

async function snapshot(tx: Tx, user: PublicUser, versionId: string) {
  const version = await loadVersion(tx, user, versionId);
  const [attempts, rubric] = await Promise.all([
    tx.attempt.findMany({
      where: { assessmentVersionId: version.id },
      orderBy: [{ finalizedAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        state: true,
        candidate: { select: { name: true } },
        gradeJobs: {
          where: { kind: "FINAL" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            state: true,
            totalMarks: true,
            maximumMarks: true,
            questions: {
              orderBy: { item: { position: "asc" } },
              select: {
                itemId: true,
                item: {
                  select: {
                    position: true,
                    questionVersion: { select: { kind: true } },
                  },
                },
                cases: { select: { state: true, time: true } },
                codeEvaluation: {
                  select: { state: true, language: true, metrics: true },
                },
              },
            },
          },
        },
      },
    }),
    tx.scoringRubric.findFirst({
      where: { assessmentVersionId: version.id },
      orderBy: { version: "desc" },
      select: {
        version: true,
        correctnessWeight: true,
        runtimeWeight: true,
      },
    }),
  ]);
  const rubricVersion = rubric?.version ?? 0;
  const weights = rubric ?? DEFAULT_RUBRIC;
  const overrides = attempts.length
    ? await tx.evaluationOverride.findMany({
        where: {
          assessmentVersionId: version.id,
          rubricVersion,
          attemptId: { in: attempts.map((attempt) => attempt.id) },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          attemptId: true,
          afterScore: true,
          reason: true,
          createdAt: true,
          actor: { select: { name: true } },
        },
      })
    : [];
  const latestOverride = new Map<
    string,
    (typeof overrides)[number]
  >();
  for (const override of overrides) {
    if (!latestOverride.has(override.attemptId))
      latestOverride.set(override.attemptId, override);
  }
  const candidates = attempts.map((attempt) => {
    const job = attempt.gradeJobs[0];
    const override = latestOverride.get(attempt.id);
    return {
      attemptId: attempt.id,
      candidateName: attempt.candidate.name,
      attemptState: attempt.state,
      gradeState: job?.state ?? null,
      totalMarks: job?.totalMarks?.toFixed(2) ?? null,
      maximumMarks: job?.maximumMarks.toFixed(2) ?? "0.00",
      questions:
        job?.questions.map((question) => ({
          itemId: question.itemId,
          kind: question.item.questionVersion.kind,
          cases: question.cases.map((test) => ({
            state: test.state,
            time: test.time,
          })),
        })) ?? [],
      overrideScore: override?.afterScore.toFixed(2) ?? null,
    };
  });
  const result = scoreLeaderboard(candidates, weights);
  return {
    version,
    rubricVersion,
    weights,
    attempts,
    candidates,
    latestOverride,
    ...result,
  };
}

async function refreshSnapshot(tx: Tx, user: PublicUser, versionId: string) {
  const current = await snapshot(tx, user, versionId);
  const jobByAttempt = new Map(
    current.attempts.map((attempt) => [attempt.id, attempt.gradeJobs[0]]),
  );
  const staticMetricsByAttempt = new Map(
    current.attempts.map((attempt) => [
      attempt.id,
      (attempt.gradeJobs[0]?.questions ?? []).flatMap((question) =>
        question.codeEvaluation &&
        (question.codeEvaluation.language === "python" ||
          question.codeEvaluation.language === "javascript")
          ? [
              {
                question: question.item.position,
                language: question.codeEvaluation.language,
                state: question.codeEvaluation.state,
                metrics: readStaticMetrics(question.codeEvaluation.metrics),
              },
            ]
          : [],
      ),
    ]),
  );

  for (const row of current.rows) {
    const job = jobByAttempt.get(row.attemptId);
    const digest = createHash("sha256")
      .update(
        JSON.stringify({
          rubricVersion: current.rubricVersion,
          weights: current.weights,
          candidates: current.candidates,
        }),
      )
      .digest("hex");
    const state =
      row.gradeState === "COMPLETED" && row.score !== null
        ? "READY"
        : "PROVISIONAL";
    await tx.leaderboardEntry.upsert({
      where: { attemptId: row.attemptId },
      create: {
        attemptId: row.attemptId,
        assessmentVersionId: current.version.id,
        gradeJobId: job?.id,
        rubricVersion: current.rubricVersion,
        correctnessScore: row.correctnessScore?.toFixed(2),
        runtimeScore: row.runtimeScore?.toFixed(2),
        score: row.score?.toFixed(2),
        rank: row.rank,
        tieGroup: row.tieGroup,
        state,
        breakdown: {
          correctnessScore: row.correctnessScore,
          runtimeScore: row.runtimeScore,
          score: row.score,
          rank: row.rank,
          tieGroup: row.tieGroup,
          overridden: row.overridden,
          runtimeAvailable: row.runtimeAvailable,
        },
        inputDigest: digest,
      },
      update: {
        assessmentVersionId: current.version.id,
        gradeJobId: job?.id,
        rubricVersion: current.rubricVersion,
        correctnessScore: row.correctnessScore?.toFixed(2),
        runtimeScore: row.runtimeScore?.toFixed(2),
        score: row.score?.toFixed(2),
        rank: row.rank,
        tieGroup: row.tieGroup,
        state,
        breakdown: {
          correctnessScore: row.correctnessScore,
          runtimeScore: row.runtimeScore,
          score: row.score,
          rank: row.rank,
          tieGroup: row.tieGroup,
          overridden: row.overridden,
          runtimeAvailable: row.runtimeAvailable,
        },
        inputDigest: digest,
        computedAt: new Date(),
      },
    });
  }

  return {
    assessmentVersionId: current.version.id,
    title: current.version.title,
    rubric: {
      version: current.rubricVersion,
      correctnessWeight: current.weights.correctnessWeight,
      runtimeWeight: current.weights.runtimeWeight,
    },
    provisional: current.provisional,
    evaluatedAttempts: current.rows.filter((row) => row.score !== null).length,
    totalAttempts: current.rows.length,
    policy: {
      correctness:
        "Completed final-grade marks divided by maximum marks, clamped to 0-100.",
      runtime:
        "For each coding question, compare total Judge0 time only when all hidden cases pass; the fastest accepted run scores 100. Missing accepted runtime scores 0 for that question. If no comparable accepted runtimes exist, correctness is rescaled to 100%.",
      ties: "Scores within 2 points of the top score in a group share the same competition rank.",
      incomplete:
        "Ranks are provisional until every attempt has a completed final grade.",
    },
    rows: current.rows.map((row) => ({
      ...row,
      staticMetrics: staticMetricsByAttempt.get(row.attemptId) ?? [],
      latestOverride: current.latestOverride.has(row.attemptId)
        ? {
            score: current.latestOverride
              .get(row.attemptId)!
              .afterScore.toFixed(2),
            reason: current.latestOverride.get(row.attemptId)!.reason,
            changedAt: current.latestOverride
              .get(row.attemptId)!
              .createdAt.toISOString(),
            changedBy: current.latestOverride.get(row.attemptId)!.actor.name,
          }
        : null,
    })),
  };
}

export async function getLeaderboard(user: PublicUser, versionId: string) {
  return db.$transaction((tx) =>
    refreshSnapshot(tx, user, versionId),
  );
}

export async function updateLeaderboardRubric(
  user: PublicUser,
  versionId: string,
  weights: { correctnessWeight: number; runtimeWeight: number },
) {
  return db.$transaction(async (tx) => {
    const version = await loadVersion(tx, user, versionId);
    await lockVersion(tx, version.id);
    const latest = await tx.scoringRubric.findFirst({
      where: { assessmentVersionId: version.id },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const rubricVersion = (latest?.version ?? 0) + 1;
    await tx.scoringRubric.create({
      data: {
        assessmentVersionId: version.id,
        version: rubricVersion,
        correctnessWeight: weights.correctnessWeight,
        runtimeWeight: weights.runtimeWeight,
        createdById: user.id,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        organizationId: version.assessment.organizationId,
        action: "LEADERBOARD_RUBRIC_UPDATED",
        entityType: "AssessmentVersion",
        entityId: version.id,
        details: { version: rubricVersion, ...weights },
      },
    });
    return refreshSnapshot(tx, user, versionId);
  });
}

export async function overrideLeaderboardScore(
  user: PublicUser,
  versionId: string,
  attemptId: string,
  score: number,
  reason: string,
) {
  return db.$transaction(async (tx) => {
    const version = await loadVersion(tx, user, versionId);
    await lockVersion(tx, version.id);
    const current = await snapshot(tx, user, versionId);
    const row = current.rows.find((entry) => entry.attemptId === attemptId);
    if (!row || row.score === null)
      throw new ApiError(404, "Evaluated leaderboard entry not found.");
    if (row.gradeState !== "COMPLETED")
      throw new ApiError(409, "Only completed final grades can be overridden.");
    const override = await tx.evaluationOverride.create({
      data: {
        attemptId,
        assessmentVersionId: current.version.id,
        rubricVersion: current.rubricVersion,
        beforeScore: row.score.toFixed(2),
        afterScore: score.toFixed(2),
        reason,
        actorId: user.id,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        organizationId: current.version.assessment.organizationId,
        action: "LEADERBOARD_SCORE_OVERRIDDEN",
        entityType: "Attempt",
        entityId: attemptId,
        details: {
          beforeScore: row.score,
          afterScore: score,
          rubricVersion: current.rubricVersion,
          overrideId: override.id,
        },
      },
    });
    return refreshSnapshot(tx, user, versionId);
  });
}
