import type { QuestionInput, SettingsInput } from "./contracts";
export type DraftItem = { id: string; position: number; question: QuestionInput };
export type DraftDTO = { id: string; assessmentId: string; organizationId: string; organizationName: string; ownerId: string;
  version: number; revision: number; state: "DRAFT" | "PUBLISHED"; updatedAt: string; settings: SettingsInput; totalMarks: string; items: DraftItem[];
  aiReviewJobId?: string | null; aiGenerationJob?: { id: string; status: "QUEUED" | "RUNNING" | "FAILED"; progress: number; retryAvailable: boolean; error?: string | null } | null };
export function canAddQuestion(kind: QuestionInput["kind"], existingKinds: readonly string[], settings: Pick<SettingsInput, "desiredMcqCount" | "desiredCodingCount">) {
  const target = kind === "MCQ" ? settings.desiredMcqCount : settings.desiredCodingCount;
  return existingKinds.length < 20 && existingKinds.filter(existingKind => existingKind === kind).length < target;
}
export function candidatePreview(draft: DraftDTO) {
  return { title: draft.settings.title, durationMinutes: draft.settings.durationMinutes,
    supportedLanguages: draft.settings.supportedLanguages, totalMarks: draft.totalMarks,
    questions: draft.items.map(item => {
      const q = item.question;
      const common = { id: item.id, position: item.position, kind: q.kind, title: q.title, statement: q.statement, topic: q.topic, difficulty: q.difficulty, marks: q.marks, negativePenalty: q.negativePenalty };
      if (q.kind === "MCQ") return { ...common, options: q.options.map((option, index) => ({ key: index + 1, text: option.text })) };
      return { ...common, inputFormat: q.inputFormat, outputFormat: q.outputFormat, constraints: q.constraints,
        cpuTimeMs: q.cpuTimeMs, wallTimeMs: q.wallTimeMs, memoryKb: q.memoryKb,
        languages: q.languages.map(language => ({ language: language.language, executionMode: language.executionMode, starterCode: language.starterCode })),
        samples: q.tests.filter(test => test.visibility === "SAMPLE").map(test => ({ input: test.input, expectedOutput: test.expectedOutput, explanation: test.explanation })) };
    }) };
}
