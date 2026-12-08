import { z } from "zod";
import { ASSESSMENT_LANGUAGES, MAX_ASSESSMENT_LANGUAGES } from "../assessment-languages";

const difficultySchema = z.enum(["EASY", "INTERMEDIATE", "HARD"]);
const marksSchema = z.string().regex(/^\d{1,6}(\.\d{1,2})?$/).refine((value) => Number(value) > 0);

export const generationBriefSchema = z.object({
  roleTitle: z.string().trim().min(1).max(160).optional(),
  skills: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  topics: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  level: difficultySchema.optional(),
  mcqCount: z.number().int().min(0).max(20).optional(),
  codingCount: z.number().int().min(0).max(20).optional(),
  marksPerMcq: marksSchema.optional(),
  marksPerCoding: marksSchema.optional(),
  negativeMarking: z.object({
    enabled: z.boolean(),
    penalty: marksSchema.optional(),
  }).strict().optional(),
  languages: z.array(z.enum(ASSESSMENT_LANGUAGES)).min(1).max(MAX_ASSESSMENT_LANGUAGES)
    .refine((value) => new Set(value).size === value.length, "Duplicate languages.")
    .optional(),
  durationMinutes: z.number().int().min(1).max(240).optional(),
  extraConstraints: z.string().max(8000).optional(),
  toneStyle: z.string().max(1000).optional(),
}).strict();

export type GenerationBrief = z.infer<typeof generationBriefSchema>;

export const briefExtractRequestSchema = z.object({
  text: z.string().trim().min(1).max(16000),
  assessmentVersionId: z.uuid().optional(),
}).strict();

export function sanitizeBriefText(text: string) {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

const missingPrompts: Record<string, string> = {
  roleTitle: "What role or job title is this assessment for?",
  skills: "Which required skills should the assessment cover?",
  topics: "Which specific topics should the questions cover?",
  level: "What difficulty level should the questions use: easy, intermediate, or hard?",
  mcqCount: "How many multiple-choice questions should there be?",
  codingCount: "How many coding questions should there be?",
  marksPerMcq: "How many marks should each multiple-choice question carry?",
  marksPerCoding: "How many marks should each coding question carry?",
  negativeMarking: "Should incorrect MCQ answers have a penalty?",
  negativeMarkingPenalty: "What penalty should apply to an incorrect MCQ answer?",
  languages: "Which coding languages should be allowed (up to five): Python, JavaScript, TypeScript, C, C++, C#, Java, Go, Rust, Kotlin, PHP, Swift, or SQL?",
  durationMinutes: "How long should candidates have, in minutes?",
};

export function missingBriefFields(brief: GenerationBrief) {
  const missing = [
    !brief.roleTitle && "roleTitle",
    !brief.skills?.length && "skills",
    !brief.topics?.length && "topics",
    !brief.level && "level",
    brief.mcqCount === undefined && "mcqCount",
    brief.codingCount === undefined && "codingCount",
    brief.durationMinutes === undefined && "durationMinutes",
    brief.mcqCount !== undefined && brief.mcqCount > 0 && !brief.marksPerMcq && "marksPerMcq",
    brief.codingCount !== undefined && brief.codingCount > 0 && !brief.marksPerCoding && "marksPerCoding",
    brief.mcqCount !== undefined && brief.mcqCount > 0 && !brief.negativeMarking && "negativeMarking",
    brief.negativeMarking?.enabled && !brief.negativeMarking.penalty && "negativeMarkingPenalty",
    brief.codingCount !== undefined && brief.codingCount > 0 && !brief.languages?.length && "languages",
    brief.mcqCount === 0 && brief.codingCount === 0 && "questionCounts",
  ].filter((field): field is string => Boolean(field));

  return [...new Set(missing)];
}

export function followUpQuestions(brief: GenerationBrief) {
  return missingBriefFields(brief)
    .slice(0, 3)
    .map((field) => missingPrompts[field] ?? "How many questions of each type should the assessment contain?");
}
