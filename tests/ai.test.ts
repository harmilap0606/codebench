import test from "node:test";
import assert from "node:assert/strict";
import {
  briefExtractRequestSchema,
  followUpQuestions,
  generationBriefSchema,
  missingBriefFields,
  sanitizeBriefText,
} from "../lib/ai/contracts";
import {
  assessmentGenerationRequestSchema,
  completeAssessmentSchema,
  generatedAssessmentJsonSchema,
  normalizeGeneratedAssessment,
} from "../lib/ai/assessment-generation";
import { createGeminiProvider } from "../lib/ai/gemini";
import { generateGroqCompleteAssessment } from "../lib/ai/groq";
import { createMockProvider } from "../lib/ai/mock";
import { createOllamaProvider, generateCompleteAssessment } from "../lib/ai/ollama";
import {
  PROJECT_BRIEF_EXTRACTION_SYSTEM_PROMPT,
  missingProjectBriefFields,
  projectBriefExtractRequestSchema,
  projectBriefFollowUpQuestions,
  projectBriefSchema,
} from "../lib/ai/project-brief";
import { difficultyRubrics } from "../lib/ai/rubrics";
import {
  getAiProvider,
  getAssessmentGenerator,
  getProjectBriefExtractor,
  getProjectGenerator,
} from "../lib/ai/provider";
import { generatedProjectBundleSchema } from "../lib/ai/project-generation";
import { ASSESSMENT_GENERATION_SYSTEM_PROMPT } from "../lib/ai/prompts/assessment-v1";
import { graderAdapterForProfile } from "../lib/project-assessments/grader-spec";
import { collectSpeechTranscript, speechRecognitionErrorMessage } from "../lib/ai/speech";
import { generationLeaseMs, generationRetryAvailable } from "../lib/ai/generation-retry";

test("AI generation retry is available only after the running job lease expires", () => {
  const now = Date.now();
  assert.equal(generationRetryAvailable("RUNNING", new Date(now - generationLeaseMs - 1), now), true);
  assert.equal(generationRetryAvailable("RUNNING", new Date(now - generationLeaseMs + 1), now), false);
  assert.equal(generationRetryAvailable("RUNNING", null, now), true);
  assert.equal(generationRetryAvailable("QUEUED", new Date(now - generationLeaseMs * 2), now), false);
  assert.equal(generationRetryAvailable("FAILED", new Date(now - generationLeaseMs * 2), now), false);
});

test("generated project graders must use the adapter for their runtime profile", () => {
  const project = {
    title: "React counter",
    description: "Build a small counter.",
    difficulty: "EASY",
    durationMinutes: 30,
    runtimeProfileId: "node24-react-vite-v1",
    commands: { install: null, build: "npm run build", run: "npm run dev", test: "npm test" },
    files: [
      { path: "README.md", role: "CANDIDATE", editable: false, content: "Build a counter." },
      { path: "package.json", role: "CANDIDATE", editable: false, content: "{}" },
      { path: "src/App.jsx", role: "CANDIDATE", editable: true, content: "export default function App() {}" },
      { path: "tests/app.test.js", role: "VISIBLE_TEST", editable: false, content: "Visible test instructions." },
      {
        path: "grader/private.json",
        role: "PRIVATE_GRADER",
        editable: false,
        content: JSON.stringify({
          schemaVersion: 1,
          adapter: "react-browser",
          cases: [{
            name: "counter-title",
            steps: [],
            assertions: [{ kind: "visibleText", text: "Counter" }],
            expected: [true],
          }],
        }),
      },
      { path: "reference/src/App.jsx", role: "REFERENCE", editable: false, content: "export default function App() { return <h1>Counter</h1>; }" },
    ],
  };
  assert.equal(graderAdapterForProfile("node20-function-v1"), "node-function");
  assert.equal(generatedProjectBundleSchema.safeParse(project).success, true);

  const mismatchedAdapter = {
    ...project,
    files: project.files.map(file => file.role === "PRIVATE_GRADER"
      ? { ...file, content: JSON.stringify({ schemaVersion: 1, adapter: "node-function", entry: "src/taskUtils.js#addTask", cases: [{ name: "case", args: [[], "Task"], expected: [] }] }) }
      : file),
  };
  const parsed = generatedProjectBundleSchema.safeParse(mismatchedAdapter);
  assert.equal(parsed.success, false);
  if (!parsed.success) assert.ok(parsed.error.issues.some(issue => issue.path.join(".") === "files.4.content"));
});

test("Groq assessment repair keeps coding tests when the first response omits them", async () => {
  const originalFetch = globalThis.fetch;
  const previousEnvironment = {
    AI_ENABLED: process.env.AI_ENABLED,
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_MODEL: process.env.AI_MODEL,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
  };
  process.env.AI_ENABLED = "true";
  process.env.AI_PROVIDER = "groq";
  process.env.AI_MODEL = "openai/gpt-oss-20b";
  process.env.AI_TIMEOUT_MS = "60000";
  process.env.GROQ_API_KEY = "test-groq-key";

  const fixture = completeAssessmentFixture();
  const codingQuestion = fixture.questions.find(question => question.kind === "CODING");
  assert.ok(codingQuestion && codingQuestion.kind === "CODING");
  const complete = {
    ...fixture,
    settings: { ...fixture.settings, targetMarks: "5", desiredMcqCount: 0, desiredCodingCount: 1 },
    questions: [codingQuestion],
  };
  const missingCodingTests = {
    ...complete,
    questions: complete.questions.map(question => question.kind === "CODING"
      ? Object.fromEntries(Object.entries(question).filter(([key]) => key !== "tests"))
      : question),
  };
  const responses = [missingCodingTests, complete];
  const requests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
  try {
    globalThis.fetch = async (_input, init) => {
      requests.push(JSON.parse(String(init?.body)) as typeof requests[number]);
      return new Response(JSON.stringify({
        choices: [{
          finish_reason: "stop",
          message: { role: "assistant", content: JSON.stringify(responses.shift()) },
        }],
      }), { headers: { "Content-Type": "application/json" } });
    };

    assert.deepEqual(await generateGroqCompleteAssessment("Create one beginner Python addition question."), complete);
    assert.equal(requests.length, 2);
    assert.match(requests[1]?.messages[0]?.content ?? "", /For every CODING question, include a tests array/);
    assert.match(requests[1]?.messages[1]?.content ?? "", /questions\.0\.tests/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Groq assessment repair enforces the supported Python function execution contract", async () => {
  const originalFetch = globalThis.fetch;
  const previousEnvironment = {
    AI_ENABLED: process.env.AI_ENABLED,
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_MODEL: process.env.AI_MODEL,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
  };
  process.env.AI_ENABLED = "true";
  process.env.AI_PROVIDER = "groq";
  process.env.AI_MODEL = "openai/gpt-oss-20b";
  process.env.AI_TIMEOUT_MS = "60000";
  process.env.GROQ_API_KEY = "test-groq-key";

  const fixture = completeAssessmentFixture();
  const codingQuestion = fixture.questions.find(question => question.kind === "CODING");
  assert.ok(codingQuestion && codingQuestion.kind === "CODING");
  const complete = {
    ...fixture,
    settings: { ...fixture.settings, targetMarks: "5", desiredMcqCount: 0, desiredCodingCount: 1 },
    questions: [codingQuestion],
  };
  const invalidPythonMode = {
    ...complete,
    questions: complete.questions.map(question => question.kind === "CODING"
      ? {
        ...question,
        languages: (question.languages ?? []).map(language => ({
          ...language,
          executionMode: "SCRIPT",
          testHarnessCode: "",
        })),
      }
      : question),
  };
  const responses = [invalidPythonMode, complete];
  const requests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
  try {
    globalThis.fetch = async (_input, init) => {
      requests.push(JSON.parse(String(init?.body)) as typeof requests[number]);
      return new Response(JSON.stringify({
        choices: [{
          finish_reason: "stop",
          message: { role: "assistant", content: JSON.stringify(responses.shift()) },
        }],
      }), { headers: { "Content-Type": "application/json" } });
    };

    assert.deepEqual(await generateGroqCompleteAssessment("Create one beginner Python addition question."), complete);
    assert.equal(requests.length, 2);
    assert.match(requests[1]?.messages[0]?.content ?? "", /executionMode MUST be "FUNCTION"/);
    assert.match(requests[1]?.messages[0]?.content ?? "", /non-empty testHarnessCode/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

function completeAssessmentFixture() {
  return {
    settings: {
      title: "Backend Engineer Assessment",
      jobTitle: "Backend Engineer",
      jobDescription: "Assess API design and practical problem solving.",
      skills: ["TypeScript"],
      experienceLevel: "Intermediate",
      difficulty: "INTERMEDIATE",
      durationMinutes: 60,
      opensAt: null,
      closesAt: null,
      targetMarks: "10",
      desiredMcqCount: 1,
      desiredCodingCount: 1,
      supportedLanguages: ["python"],
      attemptLimit: 1,
      negativeMarking: false,
      resultVisibility: "RECRUITER_ONLY",
      proctorMode: "CAMERA",
      topicWeights: [],
    },
    questions: [
      {
        kind: "MCQ",
        title: "HTTP method semantics",
        statement: "Which method is generally used to retrieve a resource?",
        topic: "HTTP",
        difficulty: "INTERMEDIATE",
        marks: "5",
        negativePenalty: "0",
        explanation: "GET retrieves a representation without requesting a state change.",
        options: [
          { text: "GET", isCorrect: true },
          { text: "POST", isCorrect: false },
          { text: "PATCH", isCorrect: false },
          { text: "DELETE", isCorrect: false },
        ],
      },
      {
        kind: "CODING",
        title: "Sum two integers",
        statement: "Implement add(a, b) to return the sum of two integers.",
        topic: "Basics",
        difficulty: "INTERMEDIATE",
        marks: "5",
        negativePenalty: "0",
        inputFormat: "Two space-separated integers on one line.",
        outputFormat: "Print the sum returned by add.",
        constraints: "Both values are between -1000 and 1000.",
        cpuTimeMs: 1000,
        wallTimeMs: 2000,
        memoryKb: 64000,
        languages: [{
          language: "python",
          executionMode: "FUNCTION",
          starterCode: "def add(a, b):\n    pass",
          testHarnessCode: "import sys\na, b = map(int, sys.stdin.read().split())\nprint(add(a, b))",
          referenceSolution: "def add(a, b):\n    return a + b",
        }],
        tests: [
          { visibility: "SAMPLE", input: "2 3\n", expectedOutput: "5\n", explanation: "Positive values.", weight: 0 },
          { visibility: "HIDDEN", input: "-4 9\n", expectedOutput: "5\n", explanation: "Mixed-sign values.", weight: 1 },
        ],
      },
    ],
  };
}

test("brief extraction request is bounded, strict and accepts only an optional version UUID", () => {
  assert.equal(briefExtractRequestSchema.safeParse({ text: "Backend role" }).success, true);
  assert.equal(briefExtractRequestSchema.safeParse({
    text: "Backend role",
    assessmentVersionId: "00000000-0000-4000-8000-000000000001",
  }).success, true);
  assert.equal(briefExtractRequestSchema.safeParse({ text: "role", ownerId: "attacker" }).success, false);
  assert.equal(briefExtractRequestSchema.safeParse({ text: "role", assessmentVersionId: "not-a-uuid" }).success, false);
  assert.equal(briefExtractRequestSchema.safeParse({ text: "x".repeat(16001) }).success, false);
});

test("project brief extraction is strict, bounded, and omits unsupported project metadata", () => {
  assert.equal(projectBriefExtractRequestSchema.safeParse({
    text: "Build a small React dashboard",
    revision: 3,
  }).success, true);
  assert.equal(projectBriefExtractRequestSchema.safeParse({
    text: "Build a small React dashboard",
    revision: 3,
    organizationId: "attacker",
  }).success, false);
  assert.equal(projectBriefExtractRequestSchema.safeParse({
    text: "x".repeat(16001),
    revision: 3,
  }).success, false);
  assert.equal(projectBriefExtractRequestSchema.safeParse({ text: "brief", revision: 0 }).success, false);

  const parsed = projectBriefSchema.safeParse({
    title: "Inventory dashboard",
    description: "Build a React inventory dashboard.",
    difficulty: "INTERMEDIATE",
    durationMinutes: 45,
    runtimeProfileId: "node24-react-vite-v1",
  });
  assert.equal(parsed.success, true);
  assert.equal(projectBriefSchema.safeParse({
    runtimeProfileId: "unsupported-runtime",
  }).success, false);
  assert.equal(projectBriefSchema.safeParse({
    title: "Task",
    privateTests: ["assert hidden"],
  }).success, false);
  assert.deepEqual(missingProjectBriefFields({ title: "Task" }), [
    "description", "difficulty", "durationMinutes", "runtimeProfileId",
  ]);
  assert.equal(projectBriefFollowUpQuestions({}).length, 3);
  assert.match(PROJECT_BRIEF_EXTRACTION_SYSTEM_PROMPT, /Do not generate files, code, tests, hidden cases/);
});

test("assessment generation defaults only to question types not specified by the brief", () => {
  assert.match(ASSESSMENT_GENERATION_SYSTEM_PROMPT, /specifies only coding questions, set MCQ count to 0/);
  assert.match(ASSESSMENT_GENERATION_SYSTEM_PROMPT, /specifies only MCQs, set coding count to 0/);
  assert.match(ASSESSMENT_GENERATION_SYSTEM_PROMPT, /only when the brief specifies neither a count nor a question type/);
  assert.match(ASSESSMENT_GENERATION_SYSTEM_PROMPT, /Python and JavaScript coding questions must use FUNCTION execution mode/);
  assert.match(ASSESSMENT_GENERATION_SYSTEM_PROMPT, /non-empty trusted stdin test harness/);
  assert.match(ASSESSMENT_GENERATION_SYSTEM_PROMPT, /one JSON array of positional arguments/);
  assert.match(ASSESSMENT_GENERATION_SYSTEM_PROMPT, /Other programming languages must use SCRIPT execution mode/);
  assert.match(ASSESSMENT_GENERATION_SYSTEM_PROMPT, /SQL questions must use SQL execution mode/);
  assert.match(ASSESSMENT_GENERATION_SYSTEM_PROMPT, /no more than five languages per assessment/);
});

test("speech transcripts preserve typed text and separate final from interim words", () => {
  const results = [
    { isFinal: true, length: 1, 0: { transcript: "  make an assessment " } },
    { isFinal: false, length: 1, 0: { transcript: "with three questions " } },
  ];
  assert.deepEqual(collectSpeechTranscript(results, "For a junior role"), {
    committedText: "For a junior role make an assessment",
    interimText: "with three questions",
    recognized: true,
  });
  assert.deepEqual(collectSpeechTranscript([], "x".repeat(16010)), {
    committedText: "x".repeat(16000),
    interimText: "",
    recognized: false,
  });
});

test("speech network error explains provider connectivity without blaming general internet", () => {
  const message = speechRecognitionErrorMessage("network");
  assert.match(message, /internet may be working/);
  assert.match(message, /separate speech-recognition provider/);
  assert.match(message, /VPN, proxy, or ad-blocking/);
});

test("full assessment schema requires counts, marks, exact MCQ shape, and enabled coding languages", () => {
  const assessment = completeAssessmentFixture();
  assert.equal(completeAssessmentSchema.safeParse(assessment).success, true);
  assert.equal(assessmentGenerationRequestSchema.safeParse({
    assessmentVersionId: "00000000-0000-4000-8000-000000000001",
    revision: 1,
    text: "Create a backend assessment",
  }).success, true);
  assert.equal(assessmentGenerationRequestSchema.safeParse({
    assessmentVersionId: "00000000-0000-4000-8000-000000000001",
    revision: 1,
    text: "Create an assessment",
    ownerId: "attacker",
  }).success, false);

  const wrongCounts = structuredClone(assessment);
  wrongCounts.settings.desiredMcqCount = 2;
  assert.equal(completeAssessmentSchema.safeParse(wrongCounts).success, false);
  const wrongTotal = structuredClone(assessment);
  wrongTotal.settings.targetMarks = "11";
  assert.equal(completeAssessmentSchema.safeParse(wrongTotal).success, false);
  const invalidAmount = structuredClone(assessment);
  invalidAmount.questions[0]!.marks = "-5";
  assert.equal(completeAssessmentSchema.safeParse(invalidAmount).success, false);
  const wrongOptions = structuredClone(assessment);
  const wrongMcq = wrongOptions.questions[0];
  assert.ok(wrongMcq && "options" in wrongMcq && Array.isArray(wrongMcq.options));
  wrongMcq.options.pop();
  assert.equal(completeAssessmentSchema.safeParse(wrongOptions).success, false);
  const wrongLanguages = structuredClone(assessment);
  const wrongCoding = wrongLanguages.questions[1];
  assert.ok(wrongCoding && "languages" in wrongCoding && Array.isArray(wrongCoding.languages));
  const codingLanguage = wrongCoding.languages[0];
  assert.ok(codingLanguage);
  codingLanguage.language = "javascript";
  assert.equal(completeAssessmentSchema.safeParse(wrongLanguages).success, false);
  const missingHarness = structuredClone(assessment);
  const codingWithoutHarness = missingHarness.questions[1];
  assert.ok(codingWithoutHarness && "languages" in codingWithoutHarness && Array.isArray(codingWithoutHarness.languages));
  codingWithoutHarness.languages[0]!.testHarnessCode = "";
  assert.equal(completeAssessmentSchema.safeParse(missingHarness).success, false);
  const fullProgramReference = structuredClone(assessment);
  const legacyCoding = fullProgramReference.questions[1];
  assert.ok(legacyCoding && "languages" in legacyCoding && Array.isArray(legacyCoding.languages));
  legacyCoding.languages[0]!.executionMode = "SCRIPT";
  assert.equal(completeAssessmentSchema.safeParse(fullProgramReference).success, false);
  const scheduled = {
    ...assessment,
    settings: {
      ...assessment.settings,
      opensAt: "2026-11-01T10:00:00Z",
      closesAt: "2026-11-02T10:00:00Z",
      resultVisibility: "AFTER_CLOSE",
    },
  };
  assert.equal(completeAssessmentSchema.safeParse(scheduled).success, true);
});

test("Ollama structured output constrains marks and penalties to plain decimal strings", () => {
  const schema = generatedAssessmentJsonSchema as {
    properties: {
      settings: { properties: { targetMarks: { pattern?: string } } };
      questions: { items: { anyOf: Array<{ properties: {
        marks: { pattern?: string };
        negativePenalty: { pattern?: string };
        languages?: { items: {
          required?: string[];
          properties: {
            executionMode?: { enum?: string[] };
            starterCode?: { minLength?: number };
            testHarnessCode?: { maxLength?: number };
          };
        } };
      } }> } };
    };
  };
  const amountPattern = "^[0-9]{1,6}([.][0-9]{1,2})?$";
  assert.equal(schema.properties.settings.properties.targetMarks.pattern, amountPattern);
  for (const question of schema.properties.questions.items.anyOf) {
    assert.equal(question.properties.marks.pattern, amountPattern);
    if (!("enum" in question.properties.negativePenalty)) {
      assert.equal(question.properties.negativePenalty.pattern, amountPattern);
    }
    if (question.properties.languages) {
      const language = question.properties.languages.items;
      assert.deepEqual(language.properties.executionMode?.enum, ["FUNCTION", "SCRIPT", "SQL"]);
      assert.equal(language.properties.starterCode?.minLength, 1);
      assert.equal(language.properties.testHarnessCode?.maxLength, 16000);
      assert.ok(language.required?.includes("testHarnessCode"));
    }
  }
});

test("assessment normalization derives totals and penalties and ignores invented dates", () => {
  const fixture = completeAssessmentFixture();
  const generated = {
    ...fixture,
    settings: {
      ...fixture.settings,
      targetMarks: "999",
      opensAt: "2026-12-20T10:00:00Z",
      closesAt: "2026-12-10T10:00:00Z",
      resultVisibility: "AFTER_CLOSE",
    },
    questions: fixture.questions.map((question, index) => ({
      ...question,
      negativePenalty: index === 0 ? "-5" : "99",
    })),
  };

  const normalized = normalizeGeneratedAssessment(generated, "Create a 30-minute assessment.");
  assert.deepEqual(normalized, fixture);
  assert.equal(completeAssessmentSchema.safeParse(normalized).success, true);

  const explicitSchedule = normalizeGeneratedAssessment(generated, "The assessment opens on December 20, 2026 and closes on December 10, 2026.");
  assert.notDeepEqual(explicitSchedule, normalized);
  assert.equal(completeAssessmentSchema.safeParse(explicitSchedule).success, false);
});

test("assessment normalization builds missing function harnesses for supported argument formats", () => {
  for (const language of ["python", "javascript"] as const) {
    const generated = completeAssessmentFixture();
    generated.settings.supportedLanguages = [language];
    const coding = generated.questions[1]!;
    assert.ok("languages" in coding && Array.isArray(coding.languages) && "tests" in coding && Array.isArray(coding.tests));
    const configured = coding.languages[0]!;
    configured.language = language;
    configured.executionMode = "FUNCTION";
    configured.starterCode = language === "python" ? "def two_sum(nums, target):\n    pass" : "function twoSum(nums, target) {}";
    configured.referenceSolution = language === "python"
      ? "def two_sum(nums, target):\n    return [0, 1]"
      : "function twoSum(nums, target) { return [0, 1]; }";
    configured.testHarnessCode = "";
    coding.tests = coding.tests.map((test, index) => ({
      ...test,
      input: index === 0 ? "[1, 2, 3, 4, 5], 6" : "[10, 5, 2, 8, 12], 13",
      expectedOutput: index === 0 ? "[1, 4]" : "[1, 3]",
    }));

    const parsed = completeAssessmentSchema.parse(normalizeGeneratedAssessment(generated, "Create an array coding question."));
    const question = parsed.questions.find((item) => item.kind === "CODING");
    assert.ok(question && question.kind === "CODING");
    assert.ok(question.languages[0]!.testHarnessCode.includes(language === "python" ? "two_sum(*args)" : "twoSum(...args)"));
    assert.equal(question.tests[0]!.expectedOutput, "[1,4]\n");
  }

  const addition = completeAssessmentFixture();
  const additionCoding = addition.questions[1]!;
  assert.ok("languages" in additionCoding && Array.isArray(additionCoding.languages) && "tests" in additionCoding && Array.isArray(additionCoding.tests));
  additionCoding.languages[0]!.starterCode = "def add(a, b):\n    pass";
  additionCoding.languages[0]!.referenceSolution = "def add(a, b):\n    return a + b";
  additionCoding.languages[0]!.testHarnessCode = "";
  additionCoding.tests = additionCoding.tests.map((test) => ({ ...test, input: "2 3", expectedOutput: "5" }));
  assert.equal(completeAssessmentSchema.safeParse(normalizeGeneratedAssessment(addition, "Create a coding question.")).success, true);

  const invalidInput = completeAssessmentFixture();
  const invalidCoding = invalidInput.questions[1]!;
  assert.ok("languages" in invalidCoding && Array.isArray(invalidCoding.languages) && "tests" in invalidCoding && Array.isArray(invalidCoding.tests));
  invalidCoding.languages[0]!.testHarnessCode = "";
  invalidCoding.tests[0]!.input = "nums = [1, 2], target = 3";
  assert.equal(completeAssessmentSchema.safeParse(normalizeGeneratedAssessment(invalidInput, "Create a coding question.")).success, false);
});

test("assessment normalization clamps invalid negative-marking penalties safely", () => {
  const fixture = completeAssessmentFixture();
  const generated = {
    ...fixture,
    settings: { ...fixture.settings, negativeMarking: true },
    questions: fixture.questions.map((question) => question.kind === "MCQ"
      ? { ...question, negativePenalty: "-3" }
      : question),
  };
  const parsed = completeAssessmentSchema.parse(
    normalizeGeneratedAssessment(generated, "Create a coding assessment."),
  );
  const mcq = parsed.questions.find((question) => question.kind === "MCQ");
  assert.ok(mcq && mcq.kind === "MCQ");
  assert.equal(mcq.negativePenalty, "0");

  const excessivePenalty = {
    ...generated,
    questions: generated.questions.map((question) => question.kind === "MCQ"
      ? { ...question, negativePenalty: "99" }
      : question),
  };
  const excessiveParsed = completeAssessmentSchema.parse(
    normalizeGeneratedAssessment(excessivePenalty, "Create a coding assessment."),
  );
  const excessiveMcq = excessiveParsed.questions.find((question) => question.kind === "MCQ");
  assert.ok(excessiveMcq && excessiveMcq.kind === "MCQ");
  assert.equal(excessiveMcq.negativePenalty, excessiveMcq.marks);
});

test("assessment normalization bounds coding resource limits to supported values", () => {
  const fixture = completeAssessmentFixture();
  const generated = {
    ...fixture,
    questions: fixture.questions.map((question) => question.kind === "CODING"
      ? { ...question, cpuTimeMs: 9000, wallTimeMs: 10, memoryKb: 1024 }
      : question),
  };

  const normalized = normalizeGeneratedAssessment(generated, "Create a coding assessment.");
  const parsed = completeAssessmentSchema.parse(normalized);
  const coding = parsed.questions.find((question) => question.kind === "CODING");
  assert.ok(coding && coding.kind === "CODING");
  assert.equal(coding.cpuTimeMs, 5000);
  assert.equal(coding.wallTimeMs, 5000);
  assert.equal(coding.memoryKb, 64000);

  const invalidLimits = {
    ...fixture,
    questions: fixture.questions.map((question) => question.kind === "CODING"
      ? { ...question, cpuTimeMs: "invalid", wallTimeMs: -1, memoryKb: "invalid" }
      : question),
  };
  const normalizedDefaults = normalizeGeneratedAssessment(invalidLimits, "Create a coding assessment.");
  const parsedDefaults = completeAssessmentSchema.parse(normalizedDefaults);
  const defaultCoding = parsedDefaults.questions.find((question) => question.kind === "CODING");
  assert.ok(defaultCoding && defaultCoding.kind === "CODING");
  assert.equal(defaultCoding.cpuTimeMs, 2000);
  assert.equal(defaultCoding.wallTimeMs, 2000);
  assert.equal(defaultCoding.memoryKb, 128000);
});

test("assessment normalization guarantees usable sample and hidden test categories", () => {
  const fixture = completeAssessmentFixture();
  for (const originalVisibility of ["SAMPLE", "HIDDEN", "INVALID"]) {
    const generated = {
      ...fixture,
      questions: fixture.questions.map((question) => question.kind === "CODING"
        ? {
          ...question,
          tests: (question.tests ?? []).map((test, index) => ({
            ...test,
            visibility: originalVisibility,
            weight: index === 0 ? -1 : 0,
          })),
        }
        : question),
    };

    const parsed = completeAssessmentSchema.parse(
      normalizeGeneratedAssessment(generated, "Create a coding assessment."),
    );
    const coding = parsed.questions.find((question) => question.kind === "CODING");
    assert.ok(coding && coding.kind === "CODING");
    assert.equal(coding.tests.filter((test) => test.visibility === "SAMPLE").length, 1);
    assert.equal(coding.tests.filter((test) => test.visibility === "HIDDEN").length, 1);
    assert.equal(coding.tests.find((test) => test.visibility === "SAMPLE")?.weight, 0);
    assert.equal(coding.tests.find((test) => test.visibility === "HIDDEN")?.weight, 1);
  }
});

test("Ollama assessment JSON schema forbids extra object properties and bounds question counts", () => {
  const schema = generatedAssessmentJsonSchema as {
    additionalProperties?: boolean;
    properties: {
      settings: { additionalProperties?: boolean };
      questions: { minItems?: number; maxItems?: number; items: { anyOf: Array<{
        additionalProperties?: boolean;
        properties: {
          options?: { items: { additionalProperties?: boolean } };
          languages?: { items: { additionalProperties?: boolean; required?: string[]; properties: {
            executionMode?: { enum?: string[] };
            starterCode?: { minLength?: number };
            testHarnessCode?: { maxLength?: number };
          } } };
          tests?: { items: { additionalProperties?: boolean } };
          cpuTimeMs?: { minimum?: number; maximum?: number };
          wallTimeMs?: { minimum?: number; maximum?: number };
          memoryKb?: { minimum?: number; maximum?: number };
        };
      }> } };
    };
  };
  assert.equal(schema.additionalProperties, false);
  assert.equal(schema.properties.settings.additionalProperties, false);
  assert.equal(schema.properties.questions.minItems, 1);
  assert.equal(schema.properties.questions.maxItems, 20);
  for (const question of schema.properties.questions.items.anyOf) {
    assert.equal(question.additionalProperties, false);
    if (question.properties.options) assert.equal(question.properties.options.items.additionalProperties, false);
    if (question.properties.languages) assert.equal(question.properties.languages.items.additionalProperties, false);
    if (question.properties.tests) assert.equal(question.properties.tests.items.additionalProperties, false);
    if (question.properties.memoryKb) {
      assert.deepEqual(question.properties.cpuTimeMs, { type: "integer", minimum: 100, maximum: 5000 });
      assert.deepEqual(question.properties.wallTimeMs, { type: "integer", minimum: 100, maximum: 10000 });
      assert.deepEqual(question.properties.memoryKb, { type: "integer", minimum: 64000, maximum: 128000 });
    }
  }
});

test("brief schema rejects unknown fields and preserves missing values instead of filling defaults", () => {
  assert.deepEqual(generationBriefSchema.parse({ roleTitle: "Engineer" }), { roleTitle: "Engineer" });
  assert.equal(generationBriefSchema.safeParse({ roleTitle: "Engineer", seniority: "junior" }).success, false);
  assert.equal(generationBriefSchema.safeParse({ level: "MEDIUM" }).success, false);
  assert.equal(generationBriefSchema.safeParse({ languages: ["rust"] }).success, true);
  assert.equal(generationBriefSchema.safeParse({ languages: ["python", "javascript", "typescript", "rust", "sql", "go"] }).success, false);
});

test("missing brief requirements produce no more than three follow-up questions", () => {
  const missing = missingBriefFields({});
  assert.ok(missing.includes("roleTitle"));
  assert.ok(missing.includes("skills"));
  assert.equal(followUpQuestions({}).length, 3);

  const brief = {
    roleTitle: "Engineer",
    skills: ["TypeScript"],
    topics: ["API design"],
    level: "INTERMEDIATE" as const,
    mcqCount: 1,
    codingCount: 0,
    marksPerMcq: "5",
    negativeMarking: { enabled: false },
    durationMinutes: 45,
  };
  assert.deepEqual(missingBriefFields(brief), []);
  assert.deepEqual(followUpQuestions(brief), []);
});

test("conditional brief fields are requested only when the corresponding question type is included", () => {
  const missing = missingBriefFields({
    roleTitle: "Engineer",
    skills: ["TypeScript"],
    topics: ["API design"],
    level: "EASY",
    mcqCount: 0,
    codingCount: 1,
    durationMinutes: 30,
  });
  assert.ok(missing.includes("marksPerCoding"));
  assert.ok(missing.includes("languages"));
  assert.equal(missing.includes("marksPerMcq"), false);
  assert.equal(missing.includes("negativeMarking"), false);
});

test("source sanitization removes control bytes without rewriting ordinary text", () => {
  assert.equal(sanitizeBriefText(" Role\u0000 title\nSkills\tPython "), "Role title\nSkills\tPython");
});

test("mock provider is deterministic and does not invent assessment requirements", async () => {
  const provider = createMockProvider();
  assert.equal(provider.name, "mock");
  assert.deepEqual(await provider.extractBrief("Senior engineer, do not invent missing fields"), {});
  const fixture = createMockProvider({ roleTitle: "Engineer" });
  assert.deepEqual(await fixture.extractBrief("ignored"), { roleTitle: "Engineer" });
});

test("Gemini adapter validates its structured response and bounds provider output", async () => {
  const originalFetch = globalThis.fetch;
  const previousEnvironment = {
    AI_MODEL: process.env.AI_MODEL,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };
  process.env.AI_MODEL = "test-model";
  process.env.AI_TIMEOUT_MS = "20000";
  process.env.GEMINI_API_KEY = "test-key";

  try {
    let request: { url: string; init?: RequestInit } | undefined;
    globalThis.fetch = async (input, init) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify({
        status: "completed",
        steps: [{
          type: "model_output",
          content: [{ type: "text", text: JSON.stringify({ roleTitle: "Engineer", level: "INTERMEDIATE" }) }],
        }],
      }), { headers: { "Content-Type": "application/json" } });
    };

    const provider = createGeminiProvider();
    assert.deepEqual(await provider.extractBrief("Backend engineer"), {
      roleTitle: "Engineer",
      level: "INTERMEDIATE",
    });
    assert.match(request?.url ?? "", /\/v1beta\/interactions$/);
    assert.equal(new Headers(request?.init?.headers).get("x-goog-api-key"), "test-key");
    assert.equal(String(request?.init?.body).includes("test-key"), false);
    const body = JSON.parse(String(request?.init?.body)) as {
      model: string;
      store: boolean;
      response_format: { mime_type: string; schema: { type: string } };
      generation_config: { max_output_tokens: number };
    };
    assert.equal(body.model, "test-model");
    assert.equal(body.store, false);
    assert.equal(body.response_format.mime_type, "application/json");
    assert.equal(body.response_format.schema.type, "object");
    assert.equal(body.generation_config.max_output_tokens, 2048);

    globalThis.fetch = async () => new Response("x".repeat(64 * 1024 + 1));
    await assert.rejects(() => provider.extractBrief("Backend engineer"), /response exceeded the allowed size/);

    globalThis.fetch = async () => new Response(JSON.stringify({
      error: { message: "private upstream detail and test-key" },
    }), { status: 403 });
    await assert.rejects(
      () => provider.extractBrief("Backend engineer"),
      (cause: unknown) => cause instanceof Error
        && cause.message.includes("API key or its permissions")
        && !cause.message.includes("test-key")
        && !cause.message.includes("private upstream detail"),
    );
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Ollama provider uses local structured chat and validates the returned brief", async () => {
  const originalFetch = globalThis.fetch;
  const previousEnvironment = {
    AI_ENABLED: process.env.AI_ENABLED,
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_MODEL: process.env.AI_MODEL,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
    OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
  };
  process.env.AI_ENABLED = "true";
  process.env.AI_PROVIDER = "ollama";
  process.env.AI_MODEL = "qwen2.5:3b";
  process.env.AI_TIMEOUT_MS = "500000";
  process.env.OLLAMA_BASE_URL = "http://host.docker.internal:11434";

  try {
    let request: { url: string; init?: RequestInit } | undefined;
    globalThis.fetch = async (input, init) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify({
        model: "qwen2.5:3b",
        message: {
          role: "assistant",
          content: JSON.stringify({ roleTitle: "Engineer", level: "INTERMEDIATE" }),
        },
        done: true,
      }), { headers: { "Content-Type": "application/json" } });
    };

    const provider = getAiProvider();
    assert.equal(provider.name, "ollama");
    assert.deepEqual(await provider.extractBrief("Backend engineer"), {
      roleTitle: "Engineer",
      level: "INTERMEDIATE",
    });
    assert.equal(request?.url, "http://host.docker.internal:11434/api/chat");
    const body = JSON.parse(String(request?.init?.body)) as {
      model: string;
      stream: boolean;
      think: boolean;
      format: { type: string };
      options: { num_predict: number; num_ctx: number };
      messages: Array<{ role: string; content: string }>;
    };
    assert.equal(body.model, "qwen2.5:3b");
    assert.equal(body.stream, false);
    assert.equal(body.think, false);
    assert.equal(body.format.type, "object");
    assert.equal(body.options.num_predict, 512);
    assert.equal(body.options.num_ctx, 4096);
    assert.deepEqual(body.messages.map((message) => message.role), ["system", "user"]);

    globalThis.fetch = async () => new Response(JSON.stringify({
      error: "model not found",
    }), { status: 404 });
    await assert.rejects(() => provider.extractBrief("Backend engineer"), /ollama pull qwen2.5:3b/);

    process.env.OLLAMA_BASE_URL = "http://example.com";
    assert.throws(() => createOllamaProvider(), /must point to local Ollama/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Ollama project brief extraction returns only validated project details", async () => {
  const originalFetch = globalThis.fetch;
  const previousEnvironment = {
    AI_ENABLED: process.env.AI_ENABLED,
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_MODEL: process.env.AI_MODEL,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
    OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
  };
  process.env.AI_ENABLED = "true";
  process.env.AI_PROVIDER = "ollama";
  process.env.AI_MODEL = "qwen2.5:3b";
  process.env.AI_TIMEOUT_MS = "500000";
  process.env.OLLAMA_BASE_URL = "http://host.docker.internal:11434";

  try {
    let request: { url: string; init?: RequestInit } | undefined;
    let content = JSON.stringify({
      title: "Inventory dashboard",
      description: "Build a React dashboard that displays stock levels.",
      difficulty: "INTERMEDIATE",
      durationMinutes: 45,
      runtimeProfileId: "node24-react-vite-v1",
    });
    globalThis.fetch = async (input, init) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify({
        model: "qwen2.5:3b",
        message: { role: "assistant", content },
        done: true,
      }), { headers: { "Content-Type": "application/json" } });
    };

    const extractor = getProjectBriefExtractor();
    assert.equal(extractor.provider, "ollama");
    assert.equal(extractor.model, "qwen2.5:3b");
    assert.deepEqual(await extractor.extract("Build a React dashboard\u0000"), {
      title: "Inventory dashboard",
      description: "Build a React dashboard that displays stock levels.",
      difficulty: "INTERMEDIATE",
      durationMinutes: 45,
      runtimeProfileId: "node24-react-vite-v1",
    });
    assert.equal(request?.url, "http://host.docker.internal:11434/api/chat");
    const body = JSON.parse(String(request?.init?.body)) as {
      model: string;
      stream: boolean;
      think: boolean;
      format: { properties: { runtimeProfileId: { enum: string[] } } };
      options: { num_predict: number; num_ctx: number };
      messages: Array<{ role: string; content: string }>;
    };
    assert.equal(body.model, "qwen2.5:3b");
    assert.equal(body.stream, false);
    assert.equal(body.think, false);
    assert.ok(body.format.properties.runtimeProfileId.enum.includes("node24-react-vite-v1"));
    assert.equal(body.options.num_predict, 768);
    assert.equal(body.options.num_ctx, 4096);
    assert.deepEqual(body.messages.map(message => message.role), ["system", "user"]);
    assert.equal(body.messages[1]?.content, "Build a React dashboard");

    content = JSON.stringify({ title: "Task", privateTests: ["hidden"] });
    await assert.rejects(() => extractor.extract("Build a project"), /did not match the allowed fields/);

    process.env.AI_PROVIDER = "gemini";
    assert.throws(() => getProjectBriefExtractor(), /requires AI_PROVIDER=groq or ollama/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("project bundle generation uses Ollama without a Gemini key and validates its streamed output", async () => {
  const originalFetch = globalThis.fetch;
  const previousEnvironment = {
    AI_ENABLED: process.env.AI_ENABLED,
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_MODEL: process.env.AI_MODEL,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
    OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };
  process.env.AI_ENABLED = "true";
  process.env.AI_PROVIDER = "ollama";
  process.env.AI_MODEL = "qwen3:4b";
  process.env.AI_TIMEOUT_MS = "500000";
  process.env.OLLAMA_BASE_URL = "http://host.docker.internal:11434";
  delete process.env.GEMINI_API_KEY;

  const expected = {
    title: "Inventory dashboard",
    description: "Build a dashboard that displays stock levels and low-stock alerts.",
    difficulty: "INTERMEDIATE",
    durationMinutes: 45,
    runtimeProfileId: "node24-react-vite-v1",
    commands: { install: "npm install", build: "npm run build", run: "npm run dev", test: "npm test" },
    files: [
      { path: "README.md", role: "CANDIDATE", editable: false, content: "Build an inventory dashboard." },
      { path: "src/App.jsx", role: "CANDIDATE", editable: true, content: "export default function App() { return <main />; }" },
      { path: "package.json", role: "CANDIDATE", editable: false, content: "{\"scripts\":{\"dev\":\"vite\"}}" },
      { path: "tests/dashboard.test.js", role: "VISIBLE_TEST", editable: false, content: "Visible dashboard checks." },
      { path: "grader/private.json", role: "PRIVATE_GRADER", editable: false, content: "{\"schemaVersion\":1,\"adapter\":\"react-browser\",\"cases\":[{\"name\":\"visible-inventory\",\"steps\":[],\"assertions\":[{\"kind\":\"visibleText\",\"text\":\"Inventory\"}],\"expected\":[true]}]}" },
      { path: "reference/App.jsx", role: "REFERENCE", editable: false, content: "export default function App() { return <main>Inventory</main>; }" },
    ],
  };

  try {
    let request: { url: string; init?: RequestInit } | undefined;
    let responseContent = JSON.stringify(expected);
    globalThis.fetch = async (input, init) => {
      request = { url: String(input), init };
      const payload = new TextEncoder().encode([
        JSON.stringify({ message: { role: "assistant", content: responseContent.slice(0, 71) }, done: false }),
        JSON.stringify({ message: { role: "assistant", content: responseContent.slice(71) }, done: true }),
        "",
      ].join("\n"));
      return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(payload.slice(0, 13));
          controller.enqueue(payload.slice(13));
          controller.close();
        },
      }), { headers: { "Content-Type": "application/x-ndjson" } });
    };

    const generator = getProjectGenerator();
    assert.equal(generator.provider, "ollama");
    assert.equal(generator.model, "qwen3:4b");
    assert.deepEqual(await generator.generate("Build an inventory dashboard."), expected);
    assert.equal(request?.url, "http://host.docker.internal:11434/api/chat");
    const body = JSON.parse(String(request?.init?.body)) as {
      model: string;
      stream: boolean;
      think: boolean;
      format: { type: string; additionalProperties: boolean };
      options: { num_predict: number; num_ctx: number };
      messages: Array<{ role: string; content: string }>;
    };
    assert.equal(body.model, "qwen3:4b");
    assert.equal(body.stream, true);
    assert.equal(body.think, false);
    assert.equal(body.format.type, "object");
    assert.equal(body.format.additionalProperties, false);
    assert.equal(body.options.num_predict, 8192);
    assert.equal(body.options.num_ctx, 16384);
    assert.deepEqual(body.messages.map(message => message.role), ["system", "user"]);

    responseContent = JSON.stringify({ ...expected, extra: true });
    await assert.rejects(() => generator.generate("Build an inventory dashboard."), /could not be repaired/);

    responseContent = JSON.stringify({
      ...expected,
      files: expected.files.map(file => file.role === "REFERENCE" ? { ...file, content: "" } : file),
    });
    await assert.rejects(() => generator.generate("Build an inventory dashboard."), /non-empty reference solution/);

    process.env.AI_PROVIDER = "gemini";
    assert.throws(() => getProjectGenerator(), /requires AI_PROVIDER=groq or ollama/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Groq handles assessment briefs, project briefs, complete assessments, and project bundles", async () => {
  const originalFetch = globalThis.fetch;
  const previousEnvironment = {
    AI_ENABLED: process.env.AI_ENABLED,
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_MODEL: process.env.AI_MODEL,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
  };
  process.env.AI_ENABLED = "true";
  process.env.AI_PROVIDER = "groq";
  process.env.AI_MODEL = "openai/gpt-oss-20b";
  process.env.AI_TIMEOUT_MS = "60000";
  process.env.GROQ_API_KEY = "test-groq-key";

  const expectedProject = {
    title: "Inventory dashboard",
    description: "Build a dashboard that displays stock levels and low-stock alerts.",
    difficulty: "INTERMEDIATE",
    durationMinutes: 45,
    runtimeProfileId: "node24-react-vite-v1",
    commands: { install: "npm install", build: "npm run build", run: "npm run dev", test: "npm test" },
    files: [
      { path: "README.md", role: "CANDIDATE", editable: false, content: "Build an inventory dashboard." },
      { path: "src/App.jsx", role: "CANDIDATE", editable: true, content: "export default function App() { return <main />; }" },
      { path: "package.json", role: "CANDIDATE", editable: false, content: "{\"scripts\":{\"dev\":\"vite\"}}" },
      { path: "tests/dashboard.test.js", role: "VISIBLE_TEST", editable: false, content: "Visible dashboard checks." },
      { path: "grader/private.json", role: "PRIVATE_GRADER", editable: false, content: "{\"schemaVersion\":1,\"adapter\":\"react-browser\",\"cases\":[{\"name\":\"visible-inventory\",\"steps\":[],\"assertions\":[{\"kind\":\"visibleText\",\"text\":\"Inventory\"}],\"expected\":[true]}]}" },
      { path: "reference/App.jsx", role: "REFERENCE", editable: false, content: "export default function App() { return <main>Inventory</main>; }" },
    ],
  };
  const invalidProject = {
    ...expectedProject,
    files: expectedProject.files.map(file => file.role === "PRIVATE_GRADER"
      ? {
        ...file,
        content: JSON.stringify({
          schemaVersion: 1,
          adapter: "node-function",
          entry: "src/utils/taskUtils.js#addTask",
          cases: [{ name: "add-task", args: [[], "Task"], expected: [{ id: 0, text: "Task", completed: false }] }],
        }),
      }
      : file),
  };
  const invalidProjectFileShapes = {
    ...expectedProject,
    files: expectedProject.files.map((file, index) => index % 2 === 1 ? file.content : file),
  };
  const responses: unknown[] = [
    { roleTitle: "Engineer", level: "INTERMEDIATE" },
    { title: "Inventory dashboard", runtimeProfileId: "node24-react-vite-v1" },
    completeAssessmentFixture(),
    invalidProject,
    expectedProject,
    invalidProjectFileShapes,
    expectedProject,
  ];

  try {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = async (input, init) => {
      requests.push({ url: String(input), init });
      return new Response(JSON.stringify({
        choices: [{
          finish_reason: "stop",
          message: { role: "assistant", content: JSON.stringify(responses.shift()) },
        }],
      }), { headers: { "Content-Type": "application/json" } });
    };

    const assessmentBriefProvider = getAiProvider();
    assert.equal(assessmentBriefProvider.name, "groq");
    assert.deepEqual(await assessmentBriefProvider.extractBrief("Backend engineer"), {
      roleTitle: "Engineer",
      level: "INTERMEDIATE",
    });

    const projectBriefExtractor = getProjectBriefExtractor();
    assert.equal(projectBriefExtractor.provider, "groq");
    assert.deepEqual(await projectBriefExtractor.extract("Build an inventory dashboard."), {
      title: "Inventory dashboard",
      runtimeProfileId: "node24-react-vite-v1",
    });

    const assessmentGenerator = getAssessmentGenerator();
    assert.equal(assessmentGenerator.provider, "groq");
    assert.equal(assessmentGenerator.model, "openai/gpt-oss-20b");
    assert.deepEqual(await assessmentGenerator.generate("Create a backend assessment"), completeAssessmentFixture());

    const projectGenerator = getProjectGenerator();
    assert.equal(projectGenerator.provider, "groq");
    assert.deepEqual(await projectGenerator.generate("Build an inventory dashboard."), expectedProject);
    assert.deepEqual(await projectGenerator.generate("Build an inventory dashboard."), expectedProject);

    assert.equal(requests.length, 7);
    for (const [index, request] of requests.entries()) {
      assert.equal(request.url, "https://api.groq.com/openai/v1/chat/completions");
      assert.equal(new Headers(request.init?.headers).get("authorization"), "Bearer test-groq-key");
      const body = JSON.parse(String(request.init?.body)) as {
        model: string;
        stream: boolean;
        reasoning_effort: string;
        max_completion_tokens: number;
        response_format: { type: string; json_schema: { strict: boolean; schema: { type: string } } };
        messages: Array<{ role: string; content: string }>;
      };
      assert.equal(body.model, "openai/gpt-oss-20b");
      assert.equal(body.stream, false);
      assert.equal(body.reasoning_effort, "low");
      assert.equal(body.response_format.type, "json_schema");
      assert.equal(body.response_format.json_schema.strict, index >= 3);
      assert.equal(body.response_format.json_schema.schema.type, "object");
      assert.deepEqual(body.messages.map(message => message.role), ["system", "user"]);
    }

    const assessmentRequest = JSON.parse(String(requests[2]?.init?.body)) as { max_completion_tokens: number };
    const projectRequest = JSON.parse(String(requests[3]?.init?.body)) as { max_completion_tokens: number };
    assert.equal(assessmentRequest.max_completion_tokens, 6144);
    assert.equal(projectRequest.max_completion_tokens, 8192);
    const projectSchema = JSON.parse(String(requests[3]?.init?.body)) as {
      response_format: {
        json_schema: {
          schema: {
            properties: { files: { items: { type: string; required: string[] } } };
          };
        };
      };
    };
    assert.equal(projectSchema.response_format.json_schema.schema.properties.files.items.type, "object");
    assert.deepEqual(projectSchema.response_format.json_schema.schema.properties.files.items.required, [
      "path", "role", "editable", "content",
    ]);
    const repairRequest = JSON.parse(String(requests[4]?.init?.body)) as {
      messages: Array<{ role: string; content: string }>;
      max_completion_tokens: number;
    };
    assert.equal(repairRequest.max_completion_tokens, 8192);
    assert.match(repairRequest.messages[0]?.content ?? "", /Repair the complete project bundle/);
    assert.match(repairRequest.messages[0]?.content ?? "", /Every files\[\] entry MUST be an object/);
    assert.match(repairRequest.messages[0]?.content ?? "", /node24-react-vite-v1=react-browser/);
    assert.match(repairRequest.messages[1]?.content ?? "", /files\.4\.content/);
    assert.match(repairRequest.messages[1]?.content ?? "", /files\.4\.content/);
    const fileShapeRepairRequest = JSON.parse(String(requests[6]?.init?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    assert.match(fileShapeRepairRequest.messages[0]?.content ?? "", /Every files\[\] entry MUST be an object/);
    assert.match(fileShapeRepairRequest.messages[1]?.content ?? "", /files\.1/);

    let strictAttempts = 0;
    globalThis.fetch = async () => {
      strictAttempts += 1;
      if (strictAttempts === 1) {
        return new Response(JSON.stringify({
          error: { message: "Failed to generate JSON. Please adjust your prompt." },
        }), { status: 400 });
      }
      return new Response(JSON.stringify({
        choices: [{
          finish_reason: "stop",
          message: { role: "assistant", content: JSON.stringify(expectedProject) },
        }],
      }));
    };
    assert.deepEqual(await projectGenerator.generate("Build an inventory dashboard."), expectedProject);
    assert.equal(strictAttempts, 2);

    const provider = getAiProvider();
    globalThis.fetch = async () => new Response(JSON.stringify({
      error: { message: "private upstream detail and test-groq-key" },
    }), { status: 401 });
    await assert.rejects(
      () => provider.extractBrief("Backend engineer"),
      (error: unknown) => error instanceof Error
        && error.message.includes("GROQ_API_KEY")
        && !error.message.includes("test-groq-key")
        && !error.message.includes("private upstream detail"),
    );

    globalThis.fetch = async () => new Response(JSON.stringify({
      error: { message: "usage limit reached" },
    }), { status: 429 });
    await assert.rejects(() => provider.extractBrief("Backend engineer"), /rate limit or usage quota/);

    globalThis.fetch = async () => new Response(JSON.stringify({
      error: { message: "Unsupported JSON Schema keyword minItems; test-groq-key gsk_secret-value" },
    }), { status: 400 });
    await assert.rejects(
      () => projectGenerator.generate("Build an inventory dashboard."),
      (error: unknown) => error instanceof Error
        && error.message.includes("Unsupported JSON Schema keyword minItems")
        && !error.message.includes("test-groq-key")
        && !error.message.includes("gsk_secret-value"),
    );

    globalThis.fetch = async () => new Response(JSON.stringify({
      choices: [{ finish_reason: "length", message: { content: "{\"roleTitle\":" } }],
    }));
    await assert.rejects(() => provider.extractBrief("Backend engineer"), /output token limit/);

    globalThis.fetch = async () => new Response(JSON.stringify({
      choices: [{ finish_reason: "stop", message: { content: "{" } }],
    }));
    await assert.rejects(() => provider.extractBrief("Backend engineer"), /malformed brief data/);

    globalThis.fetch = async () => new Response("x".repeat(64 * 1024 + 1));
    await assert.rejects(() => provider.extractBrief("Backend engineer"), /response exceeded the allowed size/);

    delete process.env.GROQ_API_KEY;
    assert.throws(() => getAiProvider(), /Configure GROQ_API_KEY and AI_MODEL/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Ollama generates and validates a complete assessment using bounded structured chat", async () => {
  const originalFetch = globalThis.fetch;
  const previousEnvironment = {
    AI_MODEL: process.env.AI_MODEL,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
    OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
  };
  process.env.AI_MODEL = "qwen3:4b";
  process.env.AI_TIMEOUT_MS = "500000";
  process.env.OLLAMA_BASE_URL = "http://host.docker.internal:11434";
  const expected = completeAssessmentFixture();

  try {
    let request: { url: string; init?: RequestInit } | undefined;
    const streamedResponse = (content: string) => {
      const payload = new TextEncoder().encode([
        JSON.stringify({ message: { role: "assistant", content: content.slice(0, 73) }, done: false }),
        JSON.stringify({ message: { role: "assistant", content: content.slice(73) }, done: true }),
        "",
      ].join("\n"));
      return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(payload.slice(0, 11));
          controller.enqueue(payload.slice(11, 127));
          controller.enqueue(payload.slice(127));
          controller.close();
        },
      }), { headers: { "Content-Type": "application/x-ndjson" } });
    };
    globalThis.fetch = async (input, init) => {
      request = { url: String(input), init };
      return streamedResponse(JSON.stringify(expected));
    };

    assert.deepEqual(await generateCompleteAssessment("Backend engineer test task"), expected);
    assert.equal(request?.url, "http://host.docker.internal:11434/api/chat");
    const body = JSON.parse(String(request?.init?.body)) as {
      keep_alive: string;
      stream: boolean;
      think: boolean;
      format: { type: string };
      options: { num_predict: number; num_ctx: number };
      messages: Array<{ role: string; content: string }>;
    };
    assert.equal(body.keep_alive, "10m");
    assert.equal(body.stream, true);
    assert.equal(body.think, false);
    assert.equal(body.format.type, "object");
    assert.equal(body.options.num_predict, 6144);
    assert.equal(body.options.num_ctx, 8192);
    assert.deepEqual(body.messages.map((message) => message.role), ["system", "user"]);

    globalThis.fetch = async () => streamedResponse(JSON.stringify({ ...expected, extra: true }));
    await assert.rejects(() => generateCompleteAssessment("Backend engineer"), /did not meet the required structure/);

    globalThis.fetch = async () => new Response(`${JSON.stringify({
      message: { role: "assistant", content: JSON.stringify(expected) },
      done: false,
    })}\n`);
    await assert.rejects(() => generateCompleteAssessment("Backend engineer"), /ended the response before generation completed/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("difficulty rubrics cover complexity, scale and bounded hidden tests", () => {
  for (const rubric of Object.values(difficultyRubrics)) {
    assert.ok(rubric.concepts.length > 10);
    assert.ok(rubric.complexity.length > 10);
    assert.ok(rubric.inputScale.length > 10);
    assert.match(rubric.hiddenTests, /\d+[–-]\d+/);
  }
});

test("AI foundation migration is additive and wired into preflight table inventory", async () => {
  const { readFileSync } = await import("node:fs");
  const { foundationTables, migrationNames } = await import("../scripts/db-safety.mjs");
  const name = "20261029000100_ai_agent_foundation";
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8");
  assert.ok(migrationNames.includes(name));
  for (const table of ["AiGenerationJob", "AiGeneratedItem", "AiProposal", "AiUsage"]) {
    assert.ok(foundationTables.includes(table));
    assert.ok(sql.includes(`CREATE TABLE "${table}"`));
  }
  assert.match(sql, /"revision" INTEGER NOT NULL/);
  assert.match(sql, /"progress" INTEGER NOT NULL DEFAULT 0/);
  assert.match(sql, /"AiGenerationJob_progress_bounded"/);
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  assert.match(sql, /DEFAULT 'MANUAL'/);
});
