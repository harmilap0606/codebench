import test from "node:test";
import assert from "node:assert/strict";
import { scoreLeaderboard } from "../lib/leaderboard/core";
import { sortLeaderboardRows } from "../lib/leaderboard/sort";

const weights = { correctnessWeight: 80, runtimeWeight: 20 };

function candidate(
  attemptId: string,
  totalMarks: string | null,
  options: {
    gradeState?: string | null;
    cases?: { state: string; time: string | null }[];
    overrideScore?: string | null;
  } = {},
) {
  return {
    attemptId,
    candidateName: attemptId,
    attemptState: "SUBMITTED",
    gradeState: options.gradeState ?? "COMPLETED",
    totalMarks,
    maximumMarks: "100.00",
    questions: options.cases
      ? [
          {
            itemId: "coding-question",
            kind: "CODING",
            cases: options.cases,
          },
        ]
      : [],
    overrideScore: options.overrideScore,
  };
}

test("scores final marks and accepted runtime with configured weights", () => {
  const result = scoreLeaderboard(
    [
      candidate("fast-half-credit", "50.00", {
        cases: [{ state: "PASSED", time: "1.0" }],
      }),
      candidate("slow-full-credit", "100.00", {
        cases: [{ state: "PASSED", time: "2.0" }],
      }),
    ],
    weights,
  );
  assert.deepEqual(
    result.rows.map((row) => [row.score, row.rank]),
    [
      [60, 2],
      [90, 1],
    ],
  );
  assert.equal(result.provisional, false);
});

test("runtime that has no accepted comparison is excluded and correctness rescales", () => {
  const result = scoreLeaderboard(
    [candidate("mcq-only", "73.25")],
    weights,
  );
  assert.equal(result.rows[0].runtimeScore, null);
  assert.equal(result.rows[0].score, 73.25);
});

test("missing accepted runtime contributes zero when other accepted runs exist", () => {
  const result = scoreLeaderboard(
    [
      candidate("accepted", "100.00", {
        cases: [{ state: "PASSED", time: "1.0" }],
      }),
      candidate("failed", "80.00", {
        cases: [{ state: "FAILED", time: "0.1" }],
      }),
    ],
    weights,
  );
  assert.equal(result.rows[1].runtimeScore, 0);
  assert.equal(result.rows[1].score, 64);
});

test("unfinished grading remains provisional and the attempt has no rank", () => {
  const result = scoreLeaderboard(
    [
      candidate("graded", "100.00"),
      candidate("pending", null, { gradeState: "RUNNING" }),
    ],
    weights,
  );
  assert.equal(result.provisional, true);
  assert.equal(result.rows[0].rank, 1);
  assert.equal(result.rows[1].rank, null);
  assert.equal(result.rows[1].score, null);
});

test("scores within two points share a competition rank", () => {
  const result = scoreLeaderboard(
    [
      candidate("one", "100.00"),
      candidate("two", "99.00"),
      candidate("three", "97.00"),
      candidate("four", "90.00"),
    ],
    { correctnessWeight: 100, runtimeWeight: 0 },
  );
  assert.deepEqual(
    result.rows.map((row) => [row.score, row.rank]),
    [
      [100, 1],
      [99, 1],
      [97, 3],
      [90, 4],
    ],
  );
});

test("manual score overrides are reflected before ranking", () => {
  const result = scoreLeaderboard(
    [
      candidate("manual", "40.00", { overrideScore: "95.50" }),
      candidate("earned", "90.00"),
    ],
    { correctnessWeight: 100, runtimeWeight: 0 },
  );
  assert.equal(result.rows[0].score, 95.5);
  assert.equal(result.rows[0].overridden, true);
  assert.equal(result.rows[0].rank, 1);
});

test("invalid weights are rejected rather than silently normalized", () => {
  assert.throws(
    () =>
      scoreLeaderboard([candidate("one", "100.00")], {
        correctnessWeight: 90,
        runtimeWeight: 20,
      }),
    /totaling 100/,
  );
});

test("leaderboard rows sort by marks in either direction and keep ungraded rows last", () => {
  const rows = [
    { attemptId: "zero", score: 0 },
    { attemptId: "ungraded", score: null },
    { attemptId: "ten-a", score: 10 },
    { attemptId: "ten-b", score: 10 },
    { attemptId: "ten-c", score: 10 },
  ];

  assert.deepEqual(
    sortLeaderboardRows(rows, "desc").map((row) => row.attemptId),
    ["ten-a", "ten-b", "ten-c", "zero", "ungraded"],
  );
  assert.deepEqual(
    sortLeaderboardRows(rows, "asc").map((row) => row.attemptId),
    ["zero", "ten-a", "ten-b", "ten-c", "ungraded"],
  );
});
