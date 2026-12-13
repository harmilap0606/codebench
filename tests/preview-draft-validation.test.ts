import test from "node:test";
import assert from "node:assert/strict";
import {
  checkMarksBudget,
  validatePreviewDraft,
} from "../lib/ui/preview-draft-validation";

test("blocks validation when desired multi-file project is missing", () => {
  const result = validatePreviewDraft({
    mcqCount: 1,
    desiredMcq: 1,
    codingCount: 2,
    desiredCoding: 2,
    multiFileCount: 0,
    desiredMultiFile: 1,
    totalMarks: 100,
    targetMarks: 100,
    aiReviewed: true,
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.issues.some((issue) =>
      issue.includes("Multi-file project count is 0 (settings target: 1)"),
    ),
  );
});

test("blocks validation when total marks are below or above target marks", () => {
  const under = validatePreviewDraft({
    mcqCount: 1,
    desiredMcq: 1,
    codingCount: 2,
    desiredCoding: 2,
    multiFileCount: 0,
    desiredMultiFile: 0,
    totalMarks: 90,
    targetMarks: 100,
    aiReviewed: true,
  });
  assert.equal(under.valid, false);
  assert.ok(under.issues.some((i) => i.includes("90 pts")));

  const over = validatePreviewDraft({
    mcqCount: 1,
    desiredMcq: 1,
    codingCount: 2,
    desiredCoding: 2,
    multiFileCount: 1,
    desiredMultiFile: 1,
    totalMarks: 120,
    targetMarks: 100,
    aiReviewed: true,
  });
  assert.equal(over.valid, false);
  assert.ok(over.issues.some((i) => i.includes("exceeds Target marks (100 pts) by 20 pts")));
});

test("passes validation when MCQ, Coding, Multi-file counts and total marks all match exactly", () => {
  const ok = validatePreviewDraft({
    mcqCount: 1,
    desiredMcq: 1,
    codingCount: 2,
    desiredCoding: 2,
    multiFileCount: 1,
    desiredMultiFile: 1,
    totalMarks: 100,
    targetMarks: 100,
    aiReviewed: true,
  });

  assert.equal(ok.valid, true);
  assert.equal(ok.issues.length, 0);
  assert.equal(ok.totalQuestions, 4);
  assert.equal(ok.remainingMarks, 0);
});

test("checkMarksBudget prevents adding or editing marks above target marks", () => {
  const exceeded = checkMarksBudget({
    currentTotalMarks: 80,
    targetMarks: 100,
    nextItemMarks: 30,
  });
  assert.equal(exceeded.ok, false);
  assert.equal(exceeded.maxAllowedForItem, 20);
  assert.ok(exceeded.error?.includes("exceeding Target marks (100 pts)"));

  const allowedEdit = checkMarksBudget({
    currentTotalMarks: 100,
    targetMarks: 100,
    previousItemMarks: 50,
    nextItemMarks: 30,
  });
  assert.equal(allowedEdit.ok, true);
  assert.equal(allowedEdit.projectedTotal, 80);
});
