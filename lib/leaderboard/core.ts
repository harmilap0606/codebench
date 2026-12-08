export const DEFAULT_RUBRIC = {
  correctnessWeight: 80,
  runtimeWeight: 20,
} as const;

export const TIE_THRESHOLD = 2;

export type LeaderboardCase = {
  state: string;
  time: string | null;
};

export type LeaderboardQuestion = {
  itemId: string;
  kind: string;
  cases: LeaderboardCase[];
};

export type LeaderboardCandidate = {
  attemptId: string;
  candidateName: string;
  attemptState: string;
  gradeState: string | null;
  totalMarks: string | null;
  maximumMarks: string;
  questions: LeaderboardQuestion[];
  overrideScore?: string | null;
};

export type LeaderboardRow = {
  attemptId: string;
  candidateName: string;
  attemptState: string;
  gradeState: string | null;
  correctnessScore: number | null;
  runtimeScore: number | null;
  score: number | null;
  rank: number | null;
  tieGroup: number | null;
  overridden: boolean;
  runtimeAvailable: boolean;
};

function marksToCents(value: string | null): bigint | null {
  if (value === null || !/^-?\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  const result = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return negative ? -result : result;
}

function asScoreHundredths(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) return null;
  return Math.round(parsed * 100);
}

function runtimeMillis(cases: LeaderboardCase[]): number | null {
  if (!cases.length || cases.some((test) => test.state !== "PASSED")) return null;
  const times = cases.map((test) => {
    const seconds = Number(test.time);
    const millis = Math.round(seconds * 1000);
    return Number.isFinite(seconds) &&
      seconds > 0 &&
      Number.isSafeInteger(millis) &&
      millis > 0
      ? millis
      : null;
  });
  if (times.some((time) => time === null)) return null;
  const total = times.reduce<number>((sum, time) => sum + (time ?? 0), 0);
  return Number.isSafeInteger(total) ? total : null;
}

function correctnessHundredths(candidate: LeaderboardCandidate): number | null {
  if (candidate.gradeState !== "COMPLETED") return null;
  const earned = marksToCents(candidate.totalMarks);
  const maximum = marksToCents(candidate.maximumMarks);
  if (earned === null || maximum === null || maximum <= 0n) return null;
  const nonNegativeEarned =
    earned < 0n ? 0n : earned > maximum ? maximum : earned;
  return Number((nonNegativeEarned * 10000n + maximum / 2n) / maximum);
}

export function scoreLeaderboard(
  candidates: LeaderboardCandidate[],
  weights: { correctnessWeight: number; runtimeWeight: number },
): { rows: LeaderboardRow[]; provisional: boolean } {
  if (
    !Number.isInteger(weights.correctnessWeight) ||
    !Number.isInteger(weights.runtimeWeight) ||
    weights.correctnessWeight < 0 ||
    weights.runtimeWeight < 0 ||
    weights.correctnessWeight + weights.runtimeWeight !== 100
  ) {
    throw new Error("Leaderboard weights must be non-negative integers totaling 100.");
  }

  const provisional = candidates.some(
    (candidate) =>
      candidate.gradeState !== "COMPLETED" ||
      correctnessHundredths(candidate) === null,
  );
  const bestRuntimeByItem = new Map<string, number>();
  const runtimeByCandidateAndItem = new Map<string, number>();

  for (const candidate of candidates) {
    if (candidate.gradeState !== "COMPLETED") continue;
    for (const question of candidate.questions) {
      if (question.kind !== "CODING") continue;
      const runtime = runtimeMillis(question.cases);
      if (runtime === null) continue;
      runtimeByCandidateAndItem.set(
        `${candidate.attemptId}:${question.itemId}`,
        runtime,
      );
      const best = bestRuntimeByItem.get(question.itemId);
      if (best === undefined || runtime < best)
        bestRuntimeByItem.set(question.itemId, runtime);
    }
  }

  const comparableCodingItems = [...bestRuntimeByItem.keys()];
  const rows = candidates.map((candidate): LeaderboardRow => {
    const correctness = correctnessHundredths(candidate);
    const applicableOverride = asScoreHundredths(candidate.overrideScore ?? null);
    const runtimeScores = comparableCodingItems.map((itemId) => {
      const runtime = runtimeByCandidateAndItem.get(
        `${candidate.attemptId}:${itemId}`,
      );
      if (runtime === undefined) return 0;
      const best = bestRuntimeByItem.get(itemId)!;
      return Number(
        (BigInt(best) * 10000n + BigInt(runtime) / 2n) /
          BigInt(runtime),
      );
    });
    const runtime = runtimeScores.length
      ? Math.round(
          runtimeScores.reduce((sum, score) => sum + score, 0) /
            runtimeScores.length,
        )
      : null;

    let score: number | null = null;
    if (correctness !== null) {
      if (applicableOverride !== null) {
        score = applicableOverride;
      } else if (runtime === null) {
        score = correctness;
      } else {
        score = Math.round(
          (correctness * weights.correctnessWeight +
            runtime * weights.runtimeWeight) /
            100,
        );
      }
    }

    return {
      attemptId: candidate.attemptId,
      candidateName: candidate.candidateName,
      attemptState: candidate.attemptState,
      gradeState: candidate.gradeState,
      correctnessScore: correctness === null ? null : correctness / 100,
      runtimeScore: runtime === null ? null : runtime / 100,
      score: score === null ? null : score / 100,
      rank: null,
      tieGroup: null,
      overridden: applicableOverride !== null,
      runtimeAvailable: runtime !== null,
    };
  });

  const ranked = rows
    .filter((row) => row.score !== null)
    .sort(
      (left, right) =>
        right.score! - left.score! ||
        left.attemptId.localeCompare(right.attemptId),
    );
  let index = 0;
  let tieGroup = 0;
  while (index < ranked.length) {
    tieGroup += 1;
    const startScore = ranked[index].score!;
    let end = index + 1;
    while (
      end < ranked.length &&
      startScore - ranked[end].score! <= TIE_THRESHOLD
    ) {
      end += 1;
    }
    const rank = index + 1;
    for (let position = index; position < end; position += 1) {
      ranked[position].rank = rank;
      ranked[position].tieGroup = tieGroup;
    }
    index = end;
  }

  return { rows, provisional };
}
