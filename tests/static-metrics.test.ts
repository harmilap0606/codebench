import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeStaticCode,
  MAX_STATIC_SOURCE_BYTES,
} from "../lib/analysis/static-metrics";

test("Python metrics count syntax, nesting and repeated statements without evaluating code", () => {
  const metrics = analyzeStaticCode(
    "python",
    [
      "# comment only",
      "def solve(start, graph):",
      "    for node in graph:",
      "        if node == start:",
      "            return 0",
      "    return -1",
    ].join("\n"),
  );

  assert.deepEqual(metrics, {
    sourceLineCount: 6,
    codeLineCount: 5,
    functionCount: 1,
    maximumFunctionLines: 5,
    maximumControlNesting: 2,
    repeatedStatementCount: 0,
    singleCharacterIdentifierCount: 0,
    parseErrorCount: 0,
  });
});

test("JavaScript metrics ignore comments and report repeated identifier-normalized statements", () => {
  const metrics = analyzeStaticCode(
    "javascript",
    [
      "// comment only",
      "function solve(a) {",
      "  let x = 1;",
      "  let y = 1;",
      "  if (a) { return x; }",
      "  return y;",
      "}",
    ].join("\n"),
  );

  assert.equal(metrics.sourceLineCount, 7);
  assert.equal(metrics.codeLineCount, 6);
  assert.equal(metrics.functionCount, 1);
  assert.equal(metrics.maximumFunctionLines, 6);
  assert.equal(metrics.maximumControlNesting, 1);
  assert.equal(metrics.repeatedStatementCount, 2);
  assert.equal(metrics.singleCharacterIdentifierCount, 6);
  assert.equal(metrics.parseErrorCount, 0);
});

test("malformed source is reported as a parse warning and never executed", () => {
  const metrics = analyzeStaticCode("python", "def broken(:\n    return 1\n");
  assert.ok(metrics.parseErrorCount > 0);
  assert.equal(metrics.functionCount, 1);
});

test("static analysis rejects oversized source before parsing", () => {
  assert.throws(
    () => analyzeStaticCode("javascript", "x".repeat(MAX_STATIC_SOURCE_BYTES + 1)),
    /static analysis limit/,
  );
});
