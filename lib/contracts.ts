import { z } from "zod";
export const languageSchema = z.enum(["python", "javascript"]);
export type Language = z.infer<typeof languageSchema>;
export const sourceSchema = z.string().min(1).max(32000);
export const evaluationSchema = z.object({
  language: languageSchema, source: sourceSchema, mode: z.enum(["run", "submit"])
});
export type CaseVerdict = { index: number; label: string; passed: boolean; verdict: string; input?: string; expected?: string; actual?: string };
export type Evaluation = {
  id: string; mode: "run" | "submit"; language: Language; createdAt: string;
  state: "pending" | "completed" | "error"; verdict: string;
  passed: number; total: number; cases: CaseVerdict[];
};
export type PublicProblem = {
  id: string; title: string; difficulty: string; topic: string;
  description: string; inputFormat: string; outputFormat: string; constraints: string[];
  examples: { input: string; output: string; explanation: string }[];
  starters: Record<Language, string>;
};
