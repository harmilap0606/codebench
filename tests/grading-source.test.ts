import test from "node:test";
import assert from "node:assert/strict";
import { composeExecutionSource, composeSqlExecutionSource, executionForTest } from "../lib/grading/source";

test("function execution appends the trusted harness after the function solution", () => {
  const solution = "def max_product(arr):\n    return max(arr)";
  const harness =
    "import sys\narr = list(map(int, sys.stdin.read().split()))\nprint(max_product(arr))";
  assert.equal(
    composeExecutionSource(solution, "FUNCTION", harness),
    `${solution}\n\n${harness}\n`,
  );
});

test("JavaScript function solutions are combined with their Node input runner", () => {
  const source = "function add(a, b) { return a + b; }";
  const harness =
    "const fs = require('fs');\nconst [a, b] = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconsole.log(add(a, b));";
  assert.equal(
    composeExecutionSource(source, "FUNCTION", harness),
    `${source}\n\n${harness}\n`,
  );
});

test("legacy script questions keep running their original complete source", () => {
  const source = "import sys\nprint(sum(map(int, sys.stdin.read().split())))";
  assert.equal(composeExecutionSource(source, "SCRIPT", ""), source);
});

test("function mode rejects an absent harness and bounds combined source size", () => {
  assert.throws(
    () => composeExecutionSource("def solve(): pass", "FUNCTION", ""),
    /non-empty test harness/,
  );
  assert.throws(
    () => composeExecutionSource("x".repeat(32 * 1024), "FUNCTION", "y".repeat(16 * 1024 + 1)),
    /execution source limit/,
  );
});

test("SQL mode prepends each bounded fixture to the candidate query", () => {
  const fixture = "CREATE TABLE users(name TEXT);\nINSERT INTO users VALUES ('Ada');";
  const query = "SELECT name FROM users;";
  assert.equal(
    composeSqlExecutionSource(fixture, query),
    `${fixture}\n\n${query}\n`,
  );
  assert.deepEqual(executionForTest(query, "SQL", "", fixture), {
    source: `${fixture}\n\n${query}\n`,
    stdin: "",
  });
  assert.deepEqual(executionForTest("print(1)", "SCRIPT", "", "sample"), {
    source: "print(1)",
    stdin: "sample",
  });
  assert.throws(() => composeSqlExecutionSource("", query), /non-empty per-test database fixture/);
  assert.throws(() => composeExecutionSource(query, "SQL", ""), /per-test database fixture/);
});
