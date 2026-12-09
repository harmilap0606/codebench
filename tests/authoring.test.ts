import test from "node:test";
import assert from "node:assert/strict";
import { questionSchema, settingsSchema, assertEditable, ownerCanEdit, canGenerateAssessments } from "../lib/authoring/contracts";
import { canAddQuestion, candidatePreview, type DraftDTO } from "../lib/authoring/types";
import { detailInclude } from "../lib/server/authoring";
const mcq = { kind: "MCQ" as const, title: "Arrays", statement: "Which is true?", topic: "Arrays", difficulty: "EASY" as const, marks: "10", negativePenalty: "0", explanation: "PRIVATE_EXPLANATION", options: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: false }] };
const coding = { kind: "CODING" as const, title: "Pair total", statement: "Print the sum.", topic: "Arrays", difficulty: "EASY" as const, marks: "10", negativePenalty: "0" as const, inputFormat: "Two integers", outputFormat: "One integer", constraints: "Each value is bounded", cpuTimeMs: 2000, wallTimeMs: 5000, memoryKb: 128000,
  languages: [{ language: "python" as const, executionMode: "SCRIPT" as const, starterCode: "# starter", testHarnessCode: "", referenceSolution: "PRIVATE_REFERENCE" }],
  tests: [{ visibility: "SAMPLE" as const, input: "3 7\n", expectedOutput: "10\n", explanation: "Sample explanation", weight: 0 }, { visibility: "HIDDEN" as const, input: "PRIVATE_INPUT", expectedOutput: "PRIVATE_OUTPUT", explanation: "", weight: 1 }] };
const settings = { title: "Draft", jobTitle: "Engineer", jobDescription: "Role requirements", skills: ["Python"], experienceLevel: "Intermediate", difficulty: "INTERMEDIATE" as const, durationMinutes: 60, opensAt: null, closesAt: null, targetMarks: "20", desiredMcqCount: 1, desiredCodingCount: 1, supportedLanguages: ["python" as const], attemptLimit: 1 as const, negativeMarking: false, resultVisibility: "RECRUITER_ONLY" as const, proctorMode: "CAMERA" as const, topicWeights: [] };
test("manual questions validate and privileged extra fields are rejected", () => {
  assert.equal(questionSchema.safeParse(mcq).success, true); assert.equal(questionSchema.safeParse(coding).success, true);
  assert.equal(questionSchema.safeParse({ ...mcq, ownerId: "someone-else" }).success, false);
});
test("assessment settings default new drafts to required camera and entire-screen sharing", () => {
  const { proctorMode: _proctorMode, ...withoutProctorMode } = settings;
  assert.equal(settingsSchema.parse(withoutProctorMode).proctorMode, "CAMERA_SCREEN");
});
test("MCQ requires exactly one correct, distinct option and valid penalty", () => {
  assert.equal(questionSchema.safeParse({ ...mcq, options: mcq.options.map(o => ({ ...o, isCorrect: true })) }).success, false);
  assert.equal(questionSchema.safeParse({ ...mcq, options: [{ text: "A", isCorrect: true }, { text: "a", isCorrect: false }] }).success, false);
  assert.equal(questionSchema.safeParse({ ...mcq, negativePenalty: "11" }).success, false);
});
test("coding limits, language uniqueness and test weights are bounded", () => {
  assert.equal(questionSchema.safeParse({ ...coding, memoryKb: 9999999 }).success, false);
  assert.equal(questionSchema.safeParse({ ...coding, wallTimeMs: 100 }).success, false);
  assert.equal(questionSchema.safeParse({ ...coding, languages: [coding.languages[0], coding.languages[0]] }).success, false);
  assert.equal(questionSchema.safeParse({ ...coding, tests: coding.tests.map(t => ({ ...t, weight: 1 })) }).success, false);
});
test("function questions require a private harness while legacy script questions remain supported", () => {
  const functionQuestion = {
    ...coding,
    languages: [{
      language: "python",
      executionMode: "FUNCTION",
      starterCode: "def solve(values):\n    pass",
      testHarnessCode: "import sys\nprint(solve(sys.stdin.read().split()))",
      referenceSolution: "def solve(values):\n    return values",
    }],
  };
  assert.equal(questionSchema.safeParse(functionQuestion).success, true);
  assert.equal(questionSchema.safeParse({
    ...functionQuestion,
    languages: [{ ...functionQuestion.languages[0], testHarnessCode: "" }],
  }).success, false);
  assert.equal(questionSchema.safeParse(coding).success, true);
  assert.equal(questionSchema.safeParse({
    ...coding,
    languages: [{ language: "python", starterCode: "", referenceSolution: "legacy" }],
  }).success, false);
});
test("new programming languages use SCRIPT mode and SQL uses isolated fixture inputs", () => {
  const scriptQuestion = {
    ...coding,
    languages: [{
      language: "rust",
      executionMode: "SCRIPT",
      starterCode: "fn main() {}",
      testHarnessCode: "",
      referenceSolution: "fn main() {}",
    }],
  };
  assert.equal(questionSchema.safeParse(scriptQuestion).success, true);
  assert.equal(questionSchema.safeParse({
    ...scriptQuestion,
    languages: [{ ...scriptQuestion.languages[0], executionMode: "FUNCTION" }],
  }).success, false);
  const sqlQuestion = {
    ...coding,
    languages: [{
      language: "sql",
      executionMode: "SQL",
      starterCode: "SELECT name FROM users;",
      testHarnessCode: "",
      referenceSolution: "SELECT name FROM users;",
    }],
    tests: coding.tests.map(test => ({
      ...test,
      input: "CREATE TABLE users(name TEXT); INSERT INTO users VALUES ('Ada');",
    })),
  };
  assert.equal(questionSchema.safeParse(sqlQuestion).success, true);
  assert.equal(questionSchema.safeParse({
    ...sqlQuestion,
    languages: [
      ...sqlQuestion.languages,
      { ...scriptQuestion.languages[0], language: "rust" },
    ],
  }).success, false);
  assert.equal(questionSchema.safeParse({
    ...sqlQuestion,
    tests: sqlQuestion.tests.map(test => ({ ...test, input: "" })),
  }).success, false);
  assert.equal(questionSchema.safeParse({
    ...sqlQuestion,
    languages: [{ ...sqlQuestion.languages[0], executionMode: "SCRIPT" }],
  }).success, false);
});
test("settings validate date windows, counts, marks and topic targets", () => {
  assert.equal(settingsSchema.safeParse(settings).success, true);
  assert.equal(settingsSchema.safeParse({ ...settings, desiredMcqCount: 0, desiredCodingCount: 0 }).success, true);
  assert.equal(settingsSchema.safeParse({ ...settings, desiredMcqCount: 20, desiredCodingCount: 20 }).success, false);
  assert.equal(settingsSchema.safeParse({ ...settings, targetMarks: "0" }).success, false);
  assert.equal(settingsSchema.safeParse({ ...settings, opensAt: "2026-01-02T00:00:00Z", closesAt: "2026-01-01T00:00:00Z" }).success, false);
  assert.equal(settingsSchema.safeParse({ ...settings, topicWeights: [{ topic: "Arrays", percent: 50 }] }).success, false);
  assert.equal(settingsSchema.safeParse({ ...settings, supportedLanguages: ["python", "javascript", "typescript", "rust", "sql"] }).success, true);
  assert.equal(settingsSchema.safeParse({ ...settings, supportedLanguages: ["python", "javascript", "typescript", "rust", "go", "sql"] }).success, false);
});
test("question creation respects configured per-kind targets and the assessment cap", () => {
  const configured = { desiredMcqCount: 2, desiredCodingCount: 0 };
  assert.equal(canAddQuestion("MCQ", ["MCQ"], configured), true);
  assert.equal(canAddQuestion("MCQ", ["MCQ", "MCQ"], configured), false);
  assert.equal(canAddQuestion("CODING", ["MCQ"], configured), false);
  assert.equal(canAddQuestion("MCQ", Array(20).fill("MCQ"), { desiredMcqCount: 20, desiredCodingCount: 0 }), false);
});
test("ownership excludes same-organization peers and revoked memberships", () => {
  const user = { id: "owner", platformRole: "CANDIDATE", memberships: [{ organizationId: "org" }] };
  assert.equal(ownerCanEdit(user, "owner", "org"), true);
  assert.equal(ownerCanEdit(user, "peer", "org"), false);
  assert.equal(ownerCanEdit({ ...user, memberships: [] }, "owner", "org"), false);
  assert.equal(ownerCanEdit({ ...user, platformRole: "ADMIN" }, "peer", "other"), true);
  assert.equal(canGenerateAssessments({ ...user, platformRole: "ADMIN" }), false);
  assert.equal(canGenerateAssessments({ ...user, platformRole: "CANDIDATE", memberships: [] }), false);
  assert.equal(canGenerateAssessments(user), true);
});
test("draft revisions and published-state guards prevent silent overwrite", () => {
  assert.doesNotThrow(() => assertEditable("DRAFT", 2, 2));
  assert.throws(() => assertEditable("DRAFT", 2, 1));
  assert.throws(() => assertEditable("PUBLISHED", 2, 2));
});
test("draft loading considers completed jobs so older failures are not shown as current", () => {
  assert.equal(detailInclude.aiGenerationJobs.where.status.in.includes("COMPLETED"), true);
  assert.equal(detailInclude.aiGenerationJobs.take, 1);
});
test("candidate-safe preview excludes keys, hidden data, private explanations and solutions", () => {
  const draft: DraftDTO = { id: "v", assessmentId: "a", organizationId: "org", organizationName: "Org", ownerId: "owner", version: 1, revision: 1, state: "DRAFT", updatedAt: "2026-01-01T00:00:00Z", settings, totalMarks: "20.00", items: [{ id: "mcq", position: 1, question: mcq }, { id: "code", position: 2, question: coding }] };
  const serialized = JSON.stringify(candidatePreview(draft));
  for (const secret of ["PRIVATE_EXPLANATION", "PRIVATE_REFERENCE", "PRIVATE_INPUT", "PRIVATE_OUTPUT", "isCorrect", "referenceSolution"]) assert.equal(serialized.includes(secret), false);
  assert.equal(serialized.includes("Sample explanation"), true);
});
