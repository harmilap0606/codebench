import { z } from "zod";
import { questionSchema, settingsSchema } from "../authoring/contracts";
import { ASSESSMENT_LANGUAGES, MAX_ASSESSMENT_LANGUAGES } from "../assessment-languages";

const amountPattern = /^[0-9]{1,6}(\.[0-9]{1,2})?$/;
const amountJsonPattern = "^[0-9]{1,6}([.][0-9]{1,2})?$";
const explicitDatePattern = /\b(?:20\d{2}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-](?:\d{2}|\d{4})|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,\s*20\d{2})?|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+20\d{2})?|today|tomorrow|yesterday|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)|this\s+(?:week|month)\b)/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function amountString(value: unknown): string | undefined {
  const amount = typeof value === "number" && Number.isFinite(value) ? String(value) : value;
  return typeof amount === "string" && amountPattern.test(amount) ? amount : undefined;
}

function amountCents(amount: string): bigint {
  const [whole, fraction = ""] = amount.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

function boundedInteger(value: unknown, fallback: number, minimum: number, maximum: number): number {
  const parsed = typeof value === "number" || (typeof value === "string" && value.trim() !== "")
    ? Number(value)
    : Number.NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.round(parsed)));
}

function normalizeCodingTests(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const tests = value.filter(isRecord).slice(0, 25);
  if (tests.length < 2) return value;

  const samples = tests.filter((test) => test.visibility === "SAMPLE").slice(0, 5);
  const hidden = tests.filter((test) => test.visibility === "HIDDEN");
  if (!samples.length) samples.push(tests[0]!);
  if (!hidden.some((test) => !samples.includes(test))) {
    const hiddenTest = tests.find((test) => !samples.includes(test));
    if (hiddenTest) hidden.push(hiddenTest);
    else if (samples.length > 1) hidden.push(samples.pop()!);
  }

  const normalizedSamples = samples.slice(0, 5).map((test) => ({ ...test, visibility: "SAMPLE", weight: 0 }));
  const normalizedHidden = hidden.filter((test) => !samples.includes(test)).slice(0, 20).map((test) => ({
    ...test,
    visibility: "HIDDEN",
    weight: boundedInteger(test.weight, 1, 1, 1000),
  }));
  const normalized = [...normalizedSamples, ...normalizedHidden];
  return normalized.slice(0, 25);
}

function jsonFunctionHarness(language: "python" | "javascript", name: string) {
  if (language === "python") {
    return `import json\nimport sys\n\nraw = sys.stdin.read().strip()\ntry:\n    args = json.loads(raw)\n    if not isinstance(args, list):\n        args = [args]\nexcept json.JSONDecodeError:\n    try:\n        args = json.loads("[" + raw + "]")\n    except json.JSONDecodeError:\n        args = [json.loads(value) for value in raw.split()]\nresult = ${name}(*args)\nprint(json.dumps(result, separators=(",", ":")))`;
  }
  return `const fs = require("fs");\nconst raw = fs.readFileSync(0, "utf8").trim();\nlet args;\ntry {\n  args = JSON.parse(raw);\n  if (!Array.isArray(args)) args = [args];\n} catch {\n  try {\n    args = JSON.parse(\`[\${raw}]\`);\n  } catch {\n      args = raw.split(/\\s+/).map(Number);\n  }\n}\nconst result = ${name}(...args);\nconsole.log(JSON.stringify(result));`;
}

function functionName(language: "python" | "javascript", source: unknown) {
  if (typeof source !== "string") return undefined;
  const pattern = language === "python"
    ? /^\s*def\s+([A-Za-z_]\w*)\s*\(/m
    : /^\s*(?:(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\()/m;
  const match = pattern.exec(source);
  return match?.[1] ?? match?.[2];
}

function functionArguments(input: string): unknown[] | undefined {
  try {
    const parsed: unknown = JSON.parse(input);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    try {
      const parsed: unknown = JSON.parse(`[${input}]`);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      const values = input.trim().split(/\s+/);
      if (values.length && values.every((value) => value !== "" && Number.isFinite(Number(value)))) {
        return values.map(Number);
      }
    }
    return undefined;
  }
}

function addMissingFunctionHarness(question: Record<string, unknown>) {
  if (question.kind !== "CODING" || !Array.isArray(question.languages) || !Array.isArray(question.tests)) return;
  if (!question.tests.length || !question.languages.length) return;
  const languages = question.languages.filter(isRecord);
  if (languages.length !== question.languages.length || !languages.every((language) => (
    (language.language === "python" || language.language === "javascript")
    && language.executionMode === "FUNCTION"
  ))) return;
  if (languages.some((language) => typeof language.testHarnessCode === "string" && language.testHarnessCode.trim())) return;

  const normalizedTests = question.tests.map((value) => {
    if (!isRecord(value) || typeof value.input !== "string" || typeof value.expectedOutput !== "string") return undefined;
    const args = functionArguments(value.input);
    if (!args) return undefined;
    try {
      const expected = JSON.parse(value.expectedOutput) as unknown;
      const expectedOutput = JSON.stringify(expected);
      return expectedOutput === undefined ? undefined : { args, expectedOutput: `${expectedOutput}\n` };
    } catch {
      return undefined;
    }
  });
  if (!normalizedTests.every((value): value is { args: unknown[]; expectedOutput: string } => value !== undefined)) return;

  question.tests = question.tests.map((value, index) => (
    isRecord(value) ? { ...value, expectedOutput: normalizedTests[index]!.expectedOutput } : value
  ));
  question.languages = languages.map((value) => {
    if (value.language !== "python" && value.language !== "javascript") return value;
    const language = value.language;
    const starterName = functionName(language, value.starterCode);
    const referenceName = functionName(language, value.referenceSolution);
    if (!starterName || starterName !== referenceName) return value;
    return { ...value, testHarnessCode: jsonFunctionHarness(language, starterName) };
  });
}

export function normalizeGeneratedAssessment(output: unknown, brief: string): unknown {
  if (!isRecord(output) || !isRecord(output.settings) || !Array.isArray(output.questions)) return output;

  const settings = { ...output.settings };
  const questions = output.questions.map((value) => {
    if (!isRecord(value)) return value;
    const question = { ...value };
    const marks = amountString(question.marks);
    if (marks !== undefined) question.marks = marks;
    if (question.kind === "CODING" || settings.negativeMarking === false) {
      question.negativePenalty = "0";
    } else {
      const penalty = amountString(question.negativePenalty) ?? "0";
      const marks = amountString(question.marks);
      question.negativePenalty = marks !== undefined && amountCents(penalty) > amountCents(marks)
        ? marks
        : penalty;
    }
    if (question.kind === "CODING") {
      const cpuTimeMs = boundedInteger(question.cpuTimeMs, 2000, 100, 5000);
      question.cpuTimeMs = cpuTimeMs;
      question.wallTimeMs = Math.max(
        cpuTimeMs,
        boundedInteger(question.wallTimeMs, 5000, 100, 10000),
      );
      question.memoryKb = boundedInteger(question.memoryKb, 128000, 64000, 128000);
      question.tests = normalizeCodingTests(question.tests);
      addMissingFunctionHarness(question);
    }
    return question;
  });

  const questionMarks = questions.map((question) => isRecord(question) ? amountString(question.marks) : undefined);
  if (questionMarks.length && questionMarks.every((marks): marks is string => marks !== undefined)) {
    const total = questionMarks.reduce((sum, marks) => sum + amountCents(marks), 0n);
    const whole = total / 100n;
    const fraction = String(total % 100n).padStart(2, "0").replace(/0+$/, "");
    settings.targetMarks = fraction ? `${whole}.${fraction}` : String(whole);
  }

  if (!explicitDatePattern.test(brief)) {
    settings.opensAt = null;
    settings.closesAt = null;
    if (settings.resultVisibility === "AFTER_CLOSE") settings.resultVisibility = "RECRUITER_ONLY";
  }

  return { ...output, settings, questions };
}

export const completeAssessmentSchema = z.object({
  settings: settingsSchema,
  questions: z.array(questionSchema).min(1).max(20),
}).strict().superRefine(({ settings, questions }, ctx) => {
  const mcqCount = questions.filter((question) => question.kind === "MCQ").length;
  const codingCount = questions.length - mcqCount;
  if (mcqCount !== settings.desiredMcqCount || codingCount !== settings.desiredCodingCount) {
    ctx.addIssue({ code: "custom", path: ["questions"], message: "Generated question counts do not match assessment settings." });
  }
  const marksCents = questions.reduce((sum, question) => {
    const [whole, fraction = ""] = question.marks.split(".");
    return sum + BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  }, 0n);
  const [targetWhole, targetFraction = ""] = settings.targetMarks.split(".");
  const targetCents = BigInt(targetWhole) * 100n + BigInt(targetFraction.padEnd(2, "0"));
  if (marksCents !== targetCents) {
    ctx.addIssue({ code: "custom", path: ["settings", "targetMarks"], message: "Question marks must add up to the assessment target." });
  }
  for (const [index, question] of questions.entries()) {
    if (question.kind === "MCQ") {
      if (question.options.length !== 4) {
        ctx.addIssue({ code: "custom", path: ["questions", index, "options"], message: "Generated MCQs must have four options." });
      }
      if (!settings.negativeMarking && Number(question.negativePenalty) > 0) {
        ctx.addIssue({ code: "custom", path: ["questions", index, "negativePenalty"], message: "MCQ penalties require negative marking to be enabled." });
      }
    }
    if (question.kind === "CODING") {
      const generatedLanguages = new Set(question.languages.map((language) => language.language));
      const generatedSqlQuestion = generatedLanguages.has("sql");
      const requiredLanguages = generatedSqlQuestion
        ? ["sql" as const]
        : settings.supportedLanguages.filter((language) => language !== "sql");
      if (question.languages.some((language) => !settings.supportedLanguages.includes(language.language))
        || requiredLanguages.some((language) => !generatedLanguages.has(language))
        || (generatedSqlQuestion && question.languages.length !== 1)) {
        ctx.addIssue({ code: "custom", path: ["questions", index, "languages"], message: "Each coding question must include every enabled programming language, or use SQL alone as a separate question mode." });
      }
      for (const [languageIndex, language] of question.languages.entries()) {
        const expectedMode = language.language === "sql"
          ? "SQL"
          : ["python", "javascript"].includes(language.language) ? "FUNCTION" : "SCRIPT";
        if (language.executionMode !== expectedMode
          || (expectedMode === "FUNCTION" && (!language.starterCode.trim() || !language.testHarnessCode.trim()))
          || (expectedMode === "SCRIPT" && !language.starterCode.trim())
          || (expectedMode === "SQL" && question.tests.some((test) => !test.input.trim()))) {
          ctx.addIssue({
            code: "custom",
            path: ["questions", index, "languages", languageIndex],
            message: "The language requires its supported execution mode, complete starter/reference code, and valid test fixtures.",
          });
        }
      }
    }
  }
  if (settings.resultVisibility === "AFTER_CLOSE" && !settings.closesAt) {
    ctx.addIssue({ code: "custom", path: ["settings", "closesAt"], message: "After-close results require a closing date." });
  }
  if (settings.topicWeights.length) {
    const configured = new Map(settings.topicWeights.map(({ topic, percent }) => [topic.toLowerCase(), percent]));
    const totals = new Map<string, bigint>();
    for (const question of questions) {
      const [whole, fraction = ""] = question.marks.split(".");
      const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
      const topic = question.topic.toLowerCase();
      totals.set(topic, (totals.get(topic) ?? 0n) + cents);
    }
    if ([...totals.keys()].some((topic) => !configured.has(topic))
      || [...configured].some(([topic, percent]) => (totals.get(topic) ?? 0n) * 100n !== marksCents * BigInt(percent))) {
      ctx.addIssue({ code: "custom", path: ["settings", "topicWeights"], message: "Topic targets must match generated question marks." });
    }
  }
});

export type CompleteAssessment = z.infer<typeof completeAssessmentSchema>;

export const assessmentGenerationRequestSchema = z.object({
  assessmentVersionId: z.uuid(),
  revision: z.number().int().positive(),
  text: z.string().trim().min(1).max(16000),
}).strict();

export const generatedAssessmentJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    settings: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: { type: "string" },
        jobTitle: { type: "string" },
        jobDescription: { type: "string" },
        skills: { type: "array", items: { type: "string" } },
        experienceLevel: { type: "string" },
        difficulty: { type: "string", enum: ["EASY", "INTERMEDIATE", "HARD"] },
        durationMinutes: { type: "integer" },
        opensAt: { anyOf: [{ type: "string", format: "date-time" }, { type: "null" }] },
        closesAt: { anyOf: [{ type: "string", format: "date-time" }, { type: "null" }] },
        targetMarks: { type: "string", pattern: amountJsonPattern },
        desiredMcqCount: { type: "integer", minimum: 0, maximum: 20 },
        desiredCodingCount: { type: "integer", minimum: 0, maximum: 20 },
        supportedLanguages: { type: "array", minItems: 1, maxItems: MAX_ASSESSMENT_LANGUAGES, items: { type: "string", enum: ASSESSMENT_LANGUAGES } },
        attemptLimit: { type: "integer", enum: [1] },
        negativeMarking: { type: "boolean" },
        resultVisibility: { type: "string", enum: ["RECRUITER_ONLY", "AFTER_SUBMISSION", "AFTER_CLOSE"] },
        topicWeights: { type: "array", maxItems: 20, items: {
          type: "object",
          additionalProperties: false,
          properties: { topic: { type: "string" }, percent: { type: "integer" } },
          required: ["topic", "percent"],
        } },
      },
      required: ["title", "jobTitle", "jobDescription", "skills", "experienceLevel", "difficulty", "durationMinutes",
        "opensAt", "closesAt", "targetMarks", "desiredMcqCount", "desiredCodingCount", "supportedLanguages",
        "attemptLimit", "negativeMarking", "resultVisibility", "topicWeights"],
    },
    questions: {
      type: "array",
      minItems: 1,
      maxItems: 20,
      items: {
        anyOf: [
          {
            type: "object",
            additionalProperties: false,
            properties: {
              kind: { type: "string", enum: ["MCQ"] },
              title: { type: "string" },
              statement: { type: "string" },
              topic: { type: "string" },
              difficulty: { type: "string", enum: ["EASY", "INTERMEDIATE", "HARD"] },
              marks: { type: "string", pattern: amountJsonPattern },
              negativePenalty: { type: "string", pattern: amountJsonPattern },
              explanation: { type: "string" },
              options: { type: "array", minItems: 4, maxItems: 4, items: {
                type: "object",
                additionalProperties: false,
                properties: { text: { type: "string" }, isCorrect: { type: "boolean" } },
                required: ["text", "isCorrect"],
              } },
            },
            required: ["kind", "title", "statement", "topic", "difficulty", "marks", "negativePenalty", "explanation", "options"],
          },
          {
            type: "object",
            additionalProperties: false,
            properties: {
              kind: { type: "string", enum: ["CODING"] },
              title: { type: "string" },
              statement: { type: "string" },
              topic: { type: "string" },
              difficulty: { type: "string", enum: ["EASY", "INTERMEDIATE", "HARD"] },
              marks: { type: "string", pattern: amountJsonPattern },
              negativePenalty: { type: "string", enum: ["0"] },
              inputFormat: { type: "string" },
              outputFormat: { type: "string" },
              constraints: { type: "string" },
              cpuTimeMs: { type: "integer", minimum: 100, maximum: 5000 },
              wallTimeMs: { type: "integer", minimum: 100, maximum: 10000 },
              memoryKb: { type: "integer", minimum: 64000, maximum: 128000 },
              languages: { type: "array", minItems: 1, maxItems: MAX_ASSESSMENT_LANGUAGES, items: {
                type: "object",
                additionalProperties: false,
                properties: {
                  language: { type: "string", enum: ASSESSMENT_LANGUAGES },
                  executionMode: { type: "string", enum: ["FUNCTION", "SCRIPT", "SQL"] },
                  starterCode: { type: "string", minLength: 1, maxLength: 32000 },
                  testHarnessCode: { type: "string", maxLength: 16000 },
                  referenceSolution: { type: "string", maxLength: 32000 },
                },
                required: ["language", "executionMode", "starterCode", "testHarnessCode", "referenceSolution"],
              } },
              tests: { type: "array", minItems: 2, maxItems: 25, items: {
                type: "object",
                additionalProperties: false,
                properties: {
                  visibility: { type: "string", enum: ["SAMPLE", "HIDDEN"] },
                  input: { type: "string" },
                  expectedOutput: { type: "string" },
                  explanation: { type: "string" },
                  weight: { type: "integer" },
                },
                required: ["visibility", "input", "expectedOutput", "explanation", "weight"],
              } },
            },
            required: ["kind", "title", "statement", "topic", "difficulty", "marks", "negativePenalty", "inputFormat",
              "outputFormat", "constraints", "cpuTimeMs", "wallTimeMs", "memoryKb", "languages", "tests"],
          },
        ],
      },
    },
  },
  required: ["settings", "questions"],
};
