import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import {
  cents,
  money,
  mcqMarks,
  codingMarks,
  totalMarks,
  scoreVisible,
  GRADING_POLICY,
  blankCode,
  nextGradingAttempt,
  retryAttemptsAfterUnavailable,
} from "../lib/grading/core";
import { outcome } from "../lib/validation/core";
import { pollCandidateExecution } from "../lib/server/judge";
test("marks use signed integer hundredths, never binary floating point", () => {
  for (const v of ["0.00", "10.01", "-0.25", "99999999.99"])
    assert.equal(money(cents(v)), v);
  for (const v of ["NaN", "0.001", "Infinity"]) assert.throws(() => cents(v));
});
test("MCQs distinguish correct, incorrect with configured penalty, and unanswered", () => {
  assert.equal(mcqMarks("10", "2.50", true, true), "10.00");
  assert.equal(mcqMarks("10", "2.50", true, false), "-2.50");
  assert.equal(mcqMarks("10", "2.50", false, false), "0.00");
  assert.equal(mcqMarks("10", "2.50", true, null), "0.00");
});
test("weighted hidden marks round half-up exactly once per question", () => {
  assert.equal(
    codingMarks("10", [
      { state: "PASSED", weight: 1 },
      { state: "FAILED", weight: 2 },
    ]),
    "3.33",
  );
  assert.equal(
    codingMarks("0.01", [
      { state: "PASSED", weight: 1 },
      { state: "FAILED", weight: 1 },
    ]),
    "0.01",
  );
  assert.equal(codingMarks("10", [{ state: "FAILED", weight: 1 }]), "0.00");
});
test("missing, pending and infrastructure evidence never produces coding marks", () => {
  for (const state of ["UNAVAILABLE", "PENDING", "RUNNING", "UNKNOWN"])
    assert.equal(codingMarks("10", [{ state, weight: 1 }]), null);
  assert.equal(codingMarks("10", []), null);
  assert.equal(codingMarks("10", [{ state: "PASSED", weight: 0 }]), null);
  assert.equal(totalMarks(["10.00", null]), null);
});
test("profile-mismatch runs can retry after recovery without lifting the normal retry cap", () => {
  assert.equal(retryAttemptsAfterUnavailable(5, false, false), 5);
  assert.equal(retryAttemptsAfterUnavailable(6, false, false), null);
  assert.equal(retryAttemptsAfterUnavailable(6, true, false), 6);
  assert.equal(retryAttemptsAfterUnavailable(6, true, true), null);
  assert.equal(nextGradingAttempt(5), 6);
  assert.equal(nextGradingAttempt(6), 6);
});
test("assessment total floors at zero after signed question marks are summed", () => {
  assert.equal(totalMarks(["-2.50", "1.00"]), "0.00");
  assert.equal(totalMarks(["-2.50", "10.00"]), "7.50");
});
test("candidate visibility honors exact close boundary and defaults closed", () => {
  const close = new Date("2026-11-01T12:00:00Z");
  assert.equal(scoreVisible("AFTER_SUBMISSION", null, new Date()), true);
  assert.equal(
    scoreVisible("AFTER_CLOSE", close, new Date(close.getTime() - 1)),
    false,
  );
  assert.equal(scoreVisible("AFTER_CLOSE", close, close), true);
  assert.equal(scoreVisible("AFTER_CLOSE", null, new Date()), false);
  for (const rule of ["RECRUITER_ONLY", "unknown"])
    assert.equal(scoreVisible(rule, close, new Date("2030-01-01")), false);
});
test("code failures and provider failures have different grading states", () => {
  for (const id of [13, 14, 0, 15])
    assert.equal(outcome(id, "", "").state, "UNAVAILABLE");
  for (const id of [5, 6, 7, 8, 9, 10, 11, 12])
    assert.equal(outcome(id, "", "").state, "FAILED");
  assert.equal(outcome(3, "10\r\n", "10\n").state, "PASSED");
  assert.equal(outcome(3, " 10", "10").state, "FAILED");
});
test("blank-code rule is explicit and consistent with SQL ASCII whitespace trimming", () => {
  for (const s of ["", " \t\n\r\f\v"]) assert.equal(blankCode(s), true);
  assert.equal(blankCode("print(0)"), false);
  assert.equal(blankCode("\u00a0"), false);
});
test("grading migration is additive and guards incomplete/immutable/private evidence", () => {
  const sql = readFileSync(
    "prisma/migrations/20261016000700_candidate_grading/migration.sql",
    "utf8",
  );
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  for (const name of [
    "guard_grading_job",
    "guard_grading_question",
    "guard_grading_case",
  ])
    assert.ok(sql.includes(`CREATE TRIGGER ${name}`));
  assert.ok(sql.includes(GRADING_POLICY));
  assert.match(sql, /Incomplete execution evidence/);
  assert.match(sql, /Hidden execution output must remain ephemeral/);
  assert.match(sql, /Infrastructure failures cannot become incorrect answers/);
});
test("published versions permit only an audited result-visibility update", () => {
  const sql = readFileSync(
    "prisma/migrations/20261210000100_published_result_visibility/migration.sql",
    "utf8",
  );
  assert.match(sql, /NEW\."resultVisibility" IS DISTINCT FROM OLD\."resultVisibility"/);
  assert.match(
    sql,
    /to_jsonb\(NEW\) - 'resultVisibility' - 'updatedAt'\) IS NOT DISTINCT FROM \(to_jsonb\(OLD\) - 'resultVisibility' - 'updatedAt'\)/,
  );
  assert.match(sql, /Published assessment is immutable/);
});
test("candidate execution adapter decodes and bounds diagnostics without changing reference adapter", async () => {
  const old = process.env.JUDGE0_URL;
  const server = createServer((req, res) => {
    const u = new URL(req.url!, "http://local");
    assert.equal(
      u.searchParams.get("fields"),
      "status,stdout,stderr,compile_output,time,memory",
    );
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        status: { id: 6, description: "Compilation Error" },
        stdout: null,
        compile_output: Buffer.from(
          "<script>not html</script>" + "x".repeat(10000),
        ).toString("base64"),
        stderr: null,
        time: null,
        memory: null,
      }),
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  process.env.JUDGE0_URL = `http://127.0.0.1:${address.port}`;
  try {
    const r = await pollCandidateExecution("fixture");
    assert.equal(r.stdout, "");
    assert.equal(r.diagnostic.length, 8000);
    assert.ok(r.diagnostic.startsWith("<script>"));
  } finally {
    if (old === undefined) delete process.env.JUDGE0_URL;
    else process.env.JUDGE0_URL = old;
    await new Promise<void>((r) => server.close(() => r()));
  }
});
