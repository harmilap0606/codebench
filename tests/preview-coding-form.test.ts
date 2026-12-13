import test from "node:test";
import assert from "node:assert/strict";
import {
  createBlankPreviewCodingForm,
  togglePreviewCodingLanguage,
  validatePreviewCodingForm,
} from "@/lib/ui/preview-coding-form";

test("togglePreviewCodingLanguage enforces SQL mutual exclusion with programming languages", () => {
  const initial = createBlankPreviewCodingForm().languages;
  assert.equal(initial.length, 1);
  assert.equal(initial[0].language, "python");

  // Cannot add SQL while Python is active
  const triedSql = togglePreviewCodingLanguage(initial, "sql", true);
  assert.equal(triedSql.length, 1);
  assert.equal(triedSql[0].language, "python");

  // Can add JavaScript alongside Python
  const withJs = togglePreviewCodingLanguage(initial, "javascript", true);
  assert.equal(withJs.length, 2);
  assert.equal(withJs[1].executionMode, "FUNCTION");

  // Removing all programming languages allows SQL
  const empty = togglePreviewCodingLanguage(initial, "python", false);
  const sqlOnly = togglePreviewCodingLanguage(empty, "sql", true);
  assert.equal(sqlOnly.length, 1);
  assert.equal(sqlOnly[0].executionMode, "SQL");

  // Cannot add Python while SQL is active
  const triedPy = togglePreviewCodingLanguage(sqlOnly, "python", true);
  assert.equal(triedPy.length, 1);
  assert.equal(triedPy[0].language, "sql");
});

test("validatePreviewCodingForm requires harness and starter code in FUNCTION mode and reference solution", () => {
  const form = createBlankPreviewCodingForm(30);
  form.title = "LRU Cache";
  form.statement = "Implement get and put in O(1).";

  // Valid by default once title & statement are filled
  assert.equal(validatePreviewCodingForm(form).ok, true);

  // Missing harness fails in FUNCTION mode
  const missingHarness = {
    ...form,
    languages: [{ ...form.languages[0], testHarnessCode: "   " }],
  };
  const harnessRes = validatePreviewCodingForm(missingHarness);
  assert.equal(harnessRes.ok, false);
  assert.match(harnessRes.error, /private test harness/i);

  // Switching to SCRIPT mode allows empty harness and empty starter code
  const scriptMode = {
    ...form,
    languages: [
      {
        ...form.languages[0],
        executionMode: "SCRIPT" as const,
        testHarnessCode: "",
        starterCode: "",
      },
    ],
  };
  assert.equal(validatePreviewCodingForm(scriptMode).ok, true);

  // Missing reference solution fails even in SCRIPT mode
  const missingRef = {
    ...scriptMode,
    languages: [{ ...scriptMode.languages[0], referenceSolution: "" }],
  };
  const refRes = validatePreviewCodingForm(missingRef);
  assert.equal(refRes.ok, false);
  assert.match(refRes.error, /reference solution/i);
});

test("validatePreviewCodingForm requires at least one sample and one hidden test case", () => {
  const form = createBlankPreviewCodingForm(30);
  form.title = "Rate Limiter";
  form.statement = "Limit requests per window.";

  const noSamples = {
    ...form,
    tests: form.tests.filter((t) => t.visibility === "HIDDEN"),
  };
  assert.equal(validatePreviewCodingForm(noSamples).ok, false);

  const noHidden = {
    ...form,
    tests: form.tests.filter((t) => t.visibility === "SAMPLE"),
  };
  assert.equal(validatePreviewCodingForm(noHidden).ok, false);
});
