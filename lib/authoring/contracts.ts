import { z } from "zod";
import {
  ASSESSMENT_EXECUTION_MODES,
  ASSESSMENT_LANGUAGES,
  MAX_ASSESSMENT_LANGUAGES,
} from "../assessment-languages";
export const money = z.string().regex(/^\d{1,6}(\.\d{1,2})?$/, "Use a nonnegative amount with up to two decimal places.");
const difficulty = z.enum(["EASY", "INTERMEDIATE", "HARD"]);
const languages = z.array(z.enum(ASSESSMENT_LANGUAGES)).min(1).max(MAX_ASSESSMENT_LANGUAGES).refine(a => new Set(a).size === a.length, "Choose no more than five distinct languages.");
export const resultVisibilitySchema = z.enum(["RECRUITER_ONLY", "AFTER_SUBMISSION", "AFTER_CLOSE"]);
const optionalDate = z.string().datetime({ offset: true }).nullable();
const topicWeight = z.object({ topic: z.string().trim().min(1).max(80), percent: z.number().int().min(1).max(100) }).strict();
export const settingsSchema = z.object({
  title: z.string().trim().min(1).max(160), jobTitle: z.string().trim().min(1).max(160),
  jobDescription: z.string().trim().min(1).max(16000), skills: z.array(z.string().trim().min(1).max(80)).max(30),
  experienceLevel: z.string().trim().min(1).max(100), difficulty,
  durationMinutes: z.number().int().min(1).max(240), opensAt: optionalDate, closesAt: optionalDate,
  targetMarks: money.refine(v => Number(v) > 0), desiredMcqCount: z.number().int().min(0).max(20), desiredCodingCount: z.number().int().min(0).max(20),
  supportedLanguages: languages, attemptLimit: z.literal(1), negativeMarking: z.boolean(),
  resultVisibility: resultVisibilitySchema,
  proctorMode: z.enum(["OFF", "BASIC", "CAMERA", "CAMERA_SCREEN"]).default("CAMERA"),
  topicWeights: z.array(topicWeight).max(20),
}).strict().superRefine((value, ctx) => {
  if (value.opensAt && value.closesAt && Date.parse(value.opensAt) >= Date.parse(value.closesAt)) ctx.addIssue({ code: "custom", message: "Opening time must precede closing time." });
  if (value.desiredMcqCount + value.desiredCodingCount > 20) ctx.addIssue({ code: "custom", message: "Choose no more than 20 MCQ and coding questions; project tasks share the assessment limit." });
  if (new Set(value.topicWeights.map(t => t.topic.toLowerCase())).size !== value.topicWeights.length) ctx.addIssue({ code: "custom", message: "Duplicate topic weights." });
  if (value.topicWeights.length && value.topicWeights.reduce((sum, t) => sum + t.percent, 0) !== 100) ctx.addIssue({ code: "custom", message: "Topic weights must total 100%." });
});
export const createAssessmentSchema = z.object({ organizationId: z.string().uuid(), title: z.string().trim().min(1).max(160), jobTitle: z.string().trim().min(1).max(160), jobDescription: z.string().trim().min(1).max(16000) }).strict();
const common = { title: z.string().trim().min(1).max(160), statement: z.string().trim().min(1).max(16000), topic: z.string().trim().min(1).max(80), difficulty,
  marks: money.refine(v => Number(v) > 0), negativePenalty: money };
const mcqSchema = z.object({ ...common, kind: z.literal("MCQ"), explanation: z.string().max(8000),
  options: z.array(z.object({ text: z.string().trim().min(1).max(4000), isCorrect: z.boolean() }).strict()).min(2).max(6),
}).strict().superRefine((value, ctx) => {
  if (value.options.filter(o => o.isCorrect).length !== 1) ctx.addIssue({ code: "custom", message: "Exactly one MCQ option must be correct." });
  if (new Set(value.options.map(o => o.text.toLowerCase())).size !== value.options.length) ctx.addIssue({ code: "custom", message: "Duplicate answer options." });
  if (Number(value.negativePenalty) > Number(value.marks)) ctx.addIssue({ code: "custom", message: "Penalty cannot exceed question marks." });
});
const testCase = z.object({ visibility: z.enum(["SAMPLE", "HIDDEN"]), input: z.string().max(4096), expectedOutput: z.string().max(4096), explanation: z.string().max(2000), weight: z.number().int().min(0).max(1000) }).strict();
const questionLanguage = z.object({
  language: z.enum(ASSESSMENT_LANGUAGES),
  executionMode: z.enum(ASSESSMENT_EXECUTION_MODES),
  starterCode: z.string().max(32000),
  testHarnessCode: z.string().max(16000).default(""),
  referenceSolution: z.string().min(1).max(32000),
}).strict().superRefine((value, ctx) => {
  if (value.language === "sql" && value.executionMode !== "SQL") {
    ctx.addIssue({ code: "custom", path: ["executionMode"], message: "SQL questions must use SQL execution mode." });
  }
  if (value.language !== "sql" && value.executionMode === "SQL") {
    ctx.addIssue({ code: "custom", path: ["executionMode"], message: "SQL execution mode is only valid for SQL questions." });
  }
  if (!["python", "javascript"].includes(value.language) && value.language !== "sql" && value.executionMode !== "SCRIPT") {
    ctx.addIssue({ code: "custom", path: ["executionMode"], message: "New programming languages currently use complete stdin/stdout programs." });
  }
  if (value.executionMode === "SQL" && value.testHarnessCode.trim()) {
    ctx.addIssue({ code: "custom", path: ["testHarnessCode"], message: "SQL questions use test fixtures instead of a code harness." });
  }
  if (value.executionMode === "FUNCTION" && !value.starterCode.trim()) {
    ctx.addIssue({ code: "custom", path: ["starterCode"], message: "Function-based questions need a starter function signature for candidates." });
  }
  if (value.executionMode === "FUNCTION" && !value.testHarnessCode.trim()) {
    ctx.addIssue({ code: "custom", path: ["testHarnessCode"], message: "Function-based questions need a test harness that reads input and calls the solution function." });
  }
});
const codingSchema = z.object({ ...common, kind: z.literal("CODING"), negativePenalty: z.literal("0"),
  inputFormat: z.string().trim().min(1).max(8000), outputFormat: z.string().trim().min(1).max(8000), constraints: z.string().trim().min(1).max(8000),
  cpuTimeMs: z.number().int().min(100).max(5000), wallTimeMs: z.number().int().min(100).max(10000), memoryKb: z.number().int().min(64000).max(128000),
  languages: z.array(questionLanguage).min(1).max(MAX_ASSESSMENT_LANGUAGES),
  tests: z.array(testCase).min(2).max(25),
}).strict().superRefine((value, ctx) => {
  if (value.wallTimeMs < value.cpuTimeMs) ctx.addIssue({ code: "custom", message: "Wall limit must not be less than CPU limit." });
  if (new Set(value.languages.map(l => l.language)).size !== value.languages.length) ctx.addIssue({ code: "custom", message: "Duplicate language configuration." });
  if (value.languages.some(language => language.language === "sql") && value.languages.length !== 1) {
    ctx.addIssue({ code: "custom", path: ["languages"], message: "SQL runs as a separate question mode and cannot be mixed with programming languages in one question." });
  }
  const samples = value.tests.filter(t => t.visibility === "SAMPLE"), hidden = value.tests.filter(t => t.visibility === "HIDDEN");
  if (!samples.length || samples.length > 5 || !hidden.length || hidden.length > 20) ctx.addIssue({ code: "custom", message: "Provide 1–5 samples and 1–20 hidden tests." });
  if (samples.some(t => t.weight !== 0) || hidden.some(t => t.weight <= 0)) ctx.addIssue({ code: "custom", message: "Samples must have weight 0; hidden cases need positive weights." });
  if (value.languages.some(language => language.language === "sql") && value.tests.some(test => !test.input.trim())) {
    ctx.addIssue({ code: "custom", path: ["tests"], message: "Every SQL test case needs fixture SQL to create its isolated database." });
  }
});
export const questionSchema = z.union([mcqSchema, codingSchema]);
export const revisionSchema = z.number().int().positive();
export const questionRequestSchema = z.object({ revision: revisionSchema, question: questionSchema }).strict();
export const settingsRequestSchema = z.object({ revision: revisionSchema, settings: settingsSchema }).strict();
export const deleteQuestionSchema = z.object({ revision: revisionSchema }).strict();
export type SettingsInput = z.infer<typeof settingsSchema>;
export type QuestionInput = z.infer<typeof questionSchema>;
export function assertEditable(state: string, revision: number, expected: number) {
  if (state !== "DRAFT") throw new Error("Published assessment content cannot be edited.");
  if (revision !== expected) throw new Error("Draft changed in another request. Reload before saving.");
}
export function ownerCanEdit(user: { id: string; platformRole: string; memberships: { organizationId: string }[] }, ownerId: string, organizationId: string) {
  return user.platformRole === "ADMIN" || (user.id === ownerId && user.memberships.some(m => m.organizationId === organizationId));
}

export function canGenerateAssessments(user: { platformRole: string; memberships: { organizationId: string }[] }) {
  return user.platformRole !== "ADMIN" && user.memberships.length > 0;
}
