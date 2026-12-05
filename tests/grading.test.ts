import test from "node:test";
import assert from "node:assert/strict";
import { grade, normalize } from "../lib/server/grading";
import { evaluationSchema } from "../lib/contracts";
import { problem, fixtures } from "../lib/server/problem";
import { sortAttemptsByMarks } from "../lib/grading/sort-results";
const visible = { input: "3 7\n", expected: "10\n", visible: true };
test("trailing whitespace and CRLF are normalized, not internal spacing", () => { assert.equal(normalize("10\r\n"), "10"); assert.notEqual(normalize("1  0"), "1 0"); });
test("accepted execution is not sufficient for correct answer", () => { const actual = grade({ status: { id: 3, description: "Accepted" }, stdout: "9" }, visible, 0); assert.equal(actual.passed, false); assert.equal(actual.verdict, "Wrong answer"); });
test("correct sample receives accepted verdict", () => { assert.equal(grade({ status: { id: 3, description: "Accepted" }, stdout: "10\n" }, visible, 0).passed, true); });
test("hidden fixture content never enters result DTO", () => { const result = grade({ status: { id: 3, description: "Accepted" }, stdout: "secret" }, { input: "hidden", expected: "secret", visible: false }, 4); assert.equal(result.input, undefined); assert.equal(result.actual, undefined); assert.equal(result.expected, undefined); assert.ok(!JSON.stringify(result).includes("secret")); });
test("runtime failure cannot pass even when output matches", () => { assert.equal(grade({ status: { id: 6, description: "Compilation Error" }, stdout: "10" }, visible, 0).passed, false); });
test("request contract rejects unsupported language and oversized source", () => { assert.equal(evaluationSchema.safeParse({ language: "shell", source: "x", mode: "run" }).success, false); assert.equal(evaluationSchema.safeParse({ language: "python", source: "x".repeat(32001), mode: "run" }).success, false); });
test("public problem has no private fixtures or answers", () => { assert.equal("fixtures" in problem, false); assert.equal(problem.examples.length, 2); assert.equal(fixtures.filter(f => !f.visible).length, 4); });
test("author results sort actual earned marks descending by default or ascending on request", () => {
  const attempts = [
    { id: "zero", total: "0.00" },
    { id: "ten-a", total: "10.00" },
    { id: "ten-b", total: "10.00" },
    { id: "ten-c", total: "10.00" },
    { id: "pending", total: null },
  ];
  assert.deepEqual(
    sortAttemptsByMarks(attempts, "desc").map(({ id }) => id),
    ["ten-a", "ten-b", "ten-c", "zero", "pending"],
  );
  assert.deepEqual(
    sortAttemptsByMarks(attempts, "asc").map(({ id }) => id),
    ["zero", "ten-a", "ten-b", "ten-c", "pending"],
  );
});
