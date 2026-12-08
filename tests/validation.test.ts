import test from "node:test";
import assert from "node:assert/strict";
import { contentDigest, eligible, executionProfile, normalizeOutput, outcome, POLICY, sameProfile, sameValidationContent, structuralIssues, validationTasks, validationCompletion } from "../lib/validation/core";
import type { DraftDTO } from "../lib/authoring/types";
export function fixture(): DraftDTO { return { id: "v", assessmentId: "a", organizationId: "org", organizationName: "Org", ownerId: "u", version: 1, revision: 4, state: "DRAFT", updatedAt: new Date().toISOString(), totalMarks: "20.00", settings: { title: "Test", jobTitle: "Developer", jobDescription: "Requirements", skills: ["Python"], experienceLevel: "Entry", difficulty: "EASY", durationMinutes: 30, opensAt: null, closesAt: null, targetMarks: "20.00", desiredMcqCount: 1, desiredCodingCount: 1, supportedLanguages: ["python", "javascript"], attemptLimit: 1, negativeMarking: false, resultVisibility: "RECRUITER_ONLY", proctorMode: "CAMERA", topicWeights: [] }, items: [{ id: "m", position: 1, question: { kind: "MCQ", title: "MCQ", statement: "Choose A", topic: "Basics", difficulty: "EASY", marks: "10.00", negativePenalty: "0.00", explanation: "private", options: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: false }] } }, { id: "c", position: 2, question: { kind: "CODING", title: "Sum", statement: "Implement sum(a, b)", topic: "Basics", difficulty: "EASY", marks: "10.00", negativePenalty: "0", inputFormat: "Two integers", outputFormat: "One integer", constraints: "Bounded integers", cpuTimeMs: 2000, wallTimeMs: 5000, memoryKb: 128000, languages: [{ language: "python", executionMode: "FUNCTION", starterCode: "def sum_values(a, b):\n    pass", testHarnessCode: "import sys\na, b = map(int, sys.stdin.read().split())\nprint(sum_values(a, b))", referenceSolution: "def sum_values(a, b):\n    return a + b" }, { language: "javascript", executionMode: "FUNCTION", starterCode: "function sumValues(a, b) { }", testHarnessCode: "const fs = require('fs'); const [a, b] = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number); console.log(sumValues(a, b));", referenceSolution: "function sumValues(a, b) { return a + b; }" }], tests: [{ visibility: "SAMPLE", input: "3 7\n", expectedOutput: "10\n", explanation: "sum", weight: 0 }, { visibility: "HIDDEN", input: "5 5\n", expectedOutput: "10\n", explanation: "", weight: 1 }] } }] }; }
const p = { languageIds: { python: 71, javascript: 63 }, endpoint: "http://host.docker.internal:2358" };
test("complete assessment validates structurally and expands every language/test pair", () => { const d = fixture(); assert.deepEqual(structuralIssues(d), []); assert.equal(validationTasks(d).length, 4); });
test("structural validation reports the invalid question field and rule", () => {
    const d = fixture();
    const question = d.items[1].question;
    if (question.kind !== "CODING") throw Error();
    question.languages[0].testHarnessCode = "";
    assert.ok(structuralIssues(d).some(issue => issue.includes("Question 2:") && issue.includes("python test harness") && issue.includes("Function-based questions need a test harness")));
});
test("marks and question target mismatches block validation", () => { const d = fixture(); d.settings.targetMarks = "21"; assert.ok(structuralIssues(d).some(i => i.includes("marks"))); d.settings.desiredMcqCount = 2; assert.ok(structuralIssues(d).some(i => i.includes("counts"))); });
test("disabled languages and penalties block validation", () => { const d = fixture(); d.settings.supportedLanguages = ["python"]; assert.ok(structuralIssues(d).some(i => i.includes("language"))); d.items[0].question.negativePenalty = "1"; assert.ok(structuralIssues(d).some(i => i.includes("penalty"))); });
test("topic targets and after-close visibility are consistent", () => { const d = fixture(); d.settings.topicWeights = [{ topic: "Other", percent: 100 }]; assert.ok(structuralIssues(d).some(i => i.includes("Topic"))); d.settings.topicWeights = [{ topic: "basics", percent: 100 }]; assert.deepEqual(structuralIssues(d), []); d.settings.resultVisibility = "AFTER_CLOSE"; assert.ok(structuralIssues(d).some(i => i.includes("closing"))); });
test("normalization matches existing deterministic grader", () => { assert.equal(normalizeOutput("10\r\n \n"), "10"); assert.equal(outcome(3, "10\r\n", "10\n").state, "PASSED"); assert.equal(outcome(3, " 10\n", "10\n").state, "FAILED"); });
test("provider errors are not reference-solution failures", () => { for (const s of [13, 14, 999])
    assert.equal(outcome(s, null, "").state, "UNAVAILABLE"); for (const s of [5, 6, 7, 8, 9, 10, 11, 12])
    assert.equal(outcome(s, null, "10").state, "FAILED"); assert.equal(outcome(1, null, "").state, "RUNNING"); assert.equal(outcome(2, null, "").state, "RUNNING"); });
test("only passed exact-revision exact-content exact-policy results enable publication", () => { const d = fixture(), v = { state: "PASSED", revision: d.revision, digest: contentDigest(d), policyVersion: POLICY, executionProfile: p }; assert.equal(eligible(v, d, p), true); for (const state of ["QUEUED", "RUNNING", "FAILED", "UNAVAILABLE", "STALE"])
    assert.equal(eligible({ ...v, state }, d, p), false); assert.equal(eligible({ ...v, revision: 1 }, d, p), false); assert.equal(eligible({ ...v, policyVersion: "old" }, d, p), false); d.items[0].question.statement = "edited"; assert.equal(eligible(v, d, p), false); });
test("unavailable validations can be retried only against the exact saved revision and content", () => {
    const d = fixture(), run = { revision: d.revision, digest: contentDigest(d) };
    assert.equal(sameValidationContent(run, d), true);
    assert.equal(sameValidationContent({ ...run, revision: d.revision + 1 }, d), false);
    d.items[0].question.statement = "Changed";
    assert.equal(sameValidationContent(run, d), false);
});
test("hidden test/reference/rule edits change the validation fingerprint", () => { const d = fixture(), hash = contentDigest(d); const q = d.items[1].question; if (q.kind !== "CODING")
    throw Error(); q.tests[1].expectedOutput = "11"; assert.notEqual(contentDigest(d), hash); q.tests[1].expectedOutput = "10\n"; q.languages[0].referenceSolution = "print(11)"; assert.notEqual(contentDigest(d), hash); });
test("function harness and execution-mode changes invalidate old validation", () => { const d = fixture(), hash = contentDigest(d), q = d.items[1].question; if (q.kind !== "CODING")
    throw Error(); q.languages[0].testHarnessCode += "\n# changed"; assert.notEqual(contentDigest(d), hash); q.languages[0].testHarnessCode = q.languages[0].testHarnessCode.replace("\n# changed", ""); q.languages[0].executionMode = "SCRIPT"; assert.notEqual(contentDigest(d), hash); });
test("JSONB key ordering and language row ordering cannot invalidate unchanged content", () => { const d = fixture(), hash = contentDigest(d); d.updatedAt = "different"; if (d.items[1].question.kind === "CODING")
    d.items[1].question.languages.reverse(); assert.equal(contentDigest(d), hash); assert.equal(sameProfile({ endpoint: p.endpoint, languageIds: { javascript: 63, python: 71 } }, p), true); assert.equal(sameProfile({ ...p, languageIds: { ...p.languageIds, python: 70 } }, p), false); assert.equal(sameProfile({ endpoint: p.endpoint, javascript: 63, python: 71 }, p), false); });
test("project-only assessment drafts validate file roles and include private project files in their digest", () => {
    const d = fixture();
    d.items = [];
    d.settings.desiredMcqCount = 0;
    d.settings.desiredCodingCount = 0;
    d.settings.targetMarks = "10.00";
    const project = { id: "project", title: "Catalog", statement: "Implement catalog behavior", difficulty: "INTERMEDIATE", durationMinutes: 45, revision: 1, contentHash: "a".repeat(64), runtimeProfileId: "node20-express5-v1", files: [
        { path: "README.md", role: "CANDIDATE" as const, content: "Requirements", editable: false },
        { path: "src/App.jsx", role: "CANDIDATE" as const, content: "starter", editable: true },
        { path: "tests/public.test.js", role: "VISIBLE_TEST" as const, content: "public test", editable: false },
        { path: "grader/private-tests.json", role: "PRIVATE_GRADER" as const, content: JSON.stringify({
            schemaVersion: 1, adapter: "node-http", entry: "index.js",
            cases: [{ name: "catalog response", requests: [{ method: "GET", path: "/api/catalog" }], expected: { status: 200 } }],
        }), editable: false },
        { path: "reference/App.jsx", role: "REFERENCE" as const, content: "reference solution", editable: false },
    ] };
    d.projectItems = [{ id: "project-item", position: 1, marks: "10.00", project }];
    assert.equal(structuralIssues(d).length, 0);
    assert.equal(structuralIssues(d).some(issue => issue.includes("needs non-empty candidate starter files")), false);
    const hash = contentDigest(d);
    d.projectItems[0].project.files.find(file => file.role === "PRIVATE_GRADER")!.content = "changed hidden assertion";
    assert.notEqual(contentDigest(d), hash);
    d.projectItems[0].project.files.reverse();
    assert.equal(contentDigest(d), contentDigest({ ...d, projectItems: [{ ...d.projectItems[0], project: { ...d.projectItems[0].project, files: [...d.projectItems[0].project.files].reverse() } }] }));
});
test("execution configuration requires safe endpoint, core IDs, token and valid configured IDs", () => { assert.deepEqual(executionProfile({ JUDGE0_URL: p.endpoint, JUDGE0_AUTH_TOKEN: "private", JUDGE0_PYTHON_ID: "71", JUDGE0_JAVASCRIPT_ID: "63" }), p); assert.deepEqual(executionProfile({ JUDGE0_URL: p.endpoint, JUDGE0_AUTH_TOKEN: "private", JUDGE0_PYTHON_ID: "71", JUDGE0_JAVASCRIPT_ID: "63", JUDGE0_SQL_ID: "82" }), { ...p, languageIds: { ...p.languageIds, sql: 82 } }); assert.throws(() => executionProfile({})); assert.throws(() => executionProfile({ JUDGE0_URL: "http://user:secret@host" })); assert.throws(() => executionProfile({ JUDGE0_URL: p.endpoint, JUDGE0_AUTH_TOKEN: "private", JUDGE0_PYTHON_ID: "71", JUDGE0_JAVASCRIPT_ID: "63", JUDGE0_SQL_ID: "0" })); });
test("recovered infrastructure failure cannot turn into a passed run after worker interruption", () => { assert.equal(validationCompletion(["PASSED", "UNAVAILABLE"]), "UNAVAILABLE"); assert.equal(validationCompletion(["PENDING", "UNAVAILABLE"]), "UNAVAILABLE"); assert.equal(validationCompletion(["FAILED", "PENDING"]), "RUNNING"); assert.equal(validationCompletion(["PASSED", "FAILED"]), "FAILED"); assert.equal(validationCompletion(["PASSED", "PASSED"]), "PASSED"); assert.equal(validationCompletion([]), "PASSED"); assert.equal(validationCompletion(["UNKNOWN"]), "UNAVAILABLE"); });
