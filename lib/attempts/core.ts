import { z } from 'zod';
import { ASSESSMENT_LANGUAGES, type AssessmentExecutionMode, type AssessmentLanguage } from '../assessment-languages';
export const MAX_SOURCE_BYTES = 32 * 1024;
export const MAX_CODE_REVISIONS = 2000;
export const MAX_PROJECT_REVISIONS = 100;
export const startRequest = z.object({ proctoringConsent: z.boolean().optional(), cameraOptOut: z.boolean().optional(), cameraPreflight: z.boolean().optional(), screenPreflight: z.boolean().optional(), fullscreenPreflight: z.boolean().optional() }).strict();
const source = z.string().refine(v => new TextEncoder().encode(v).length <= MAX_SOURCE_BYTES, 'Source exceeds 32 KiB.');
const revision = z.number().int().min(0).max(1000000);
export const answerRequest = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('MCQ'), revision, optionId: z.uuid().nullable() }).strict(),
    z.object({ kind: z.literal('CODING'), revision, language: z.enum(ASSESSMENT_LANGUAGES), sourceCode: source }).strict(),
    z.object({ kind: z.literal('PROJECT'), revision, files: z.array(z.object({ path: z.string().min(1).max(240), content: z.string().max(1_048_576) }).strict()).max(100) }).strict().superRefine((value, ctx) => {
        const paths = new Set<string>();
        let total = 0;
        value.files.forEach((file, index) => {
            if (paths.has(file.path)) ctx.addIssue({ code: 'custom', path: ['files', index, 'path'], message: 'File paths must be unique.' });
            paths.add(file.path);
            total += new TextEncoder().encode(file.content).length;
        });
        if (total > 10 * 1024 * 1024) ctx.addIssue({ code: 'custom', path: ['files'], message: 'Project files exceed the 10 MiB submission limit.' });
    }),
]);
export const submitRequest = z.object({ revision }).strict();
export type AnswerInput = z.infer<typeof answerRequest>;
export function deadlineFor(start: Date, minutes: number, closesAt: Date | null) {
    if (!Number.isInteger(minutes) || minutes < 1)
        throw Error('Invalid duration.');
    return new Date(Math.min(start.getTime() + minutes * 60000, closesAt?.getTime() ?? Infinity));
}
export function windowState(now: Date, opensAt: Date | null, closesAt: Date | null) { return opensAt && now < opensAt ? 'NOT_OPEN' : closesAt && now >= closesAt ? 'CLOSED' : 'OPEN'; }
export function isDue(now: Date, deadline: Date) { return now >= deadline; }
export function hasAssessmentContent(questionCount: number, projectCount: number) { return questionCount > 0 || projectCount > 0; }
export function sameAnswer(current: {
    optionId: string | null;
    codeSubmission: {
        language: string;
        sourceCode: string;
    } | null;
    projectSubmission?: { files: { path: string; content: string }[] } | null;
} | null, input: AnswerInput) {
    if (!current)
        return input.kind === 'MCQ' ? input.optionId === null : input.kind === 'PROJECT' && input.files.every(file => file.content === '');
    if (input.kind === 'MCQ') return current.optionId === input.optionId;
    if (input.kind === 'CODING') return current.codeSubmission?.language === input.language && current.codeSubmission.sourceCode === input.sourceCode;
    const saved = current.projectSubmission?.files ?? [];
    return saved.length === input.files.length && input.files.every(file => saved.some(item => item.path === file.path && item.content === file.content));
}
export type AttemptReceipt = {
    id: string;
    state: 'IN_PROGRESS' | 'SUBMITTED' | 'EXPIRED';
    revision: number;
    startedAt: string;
    deadlineAt: string;
    finalizedAt: string | null;
    serverNow: string;
    answeredCount: number;
    totalQuestions: number;
};
type CandidateQuestionBase = {
    id: string;
    position: number;
    marks: string;
    negativePenalty: string;
    title: string;
    statement: string;
    inputFormat: string | null;
    outputFormat: string | null;
    constraints: string | null;
    cpuTimeMs: number | null;
    wallTimeMs: number | null;
    memoryKb: number | null;
    options: {
        id: string;
        text: string;
        position: number;
    }[];
    samples: {
        position: number;
        input: string;
        expectedOutput: string;
        explanation: string | null;
    }[];
    languages: {
        language: AssessmentLanguage;
        executionMode: AssessmentExecutionMode;
        starterCode: string;
    }[];
    answer: {
        revision: number;
        optionId: string | null;
        codeSubmission: {
            language: AssessmentLanguage;
            sourceCode: string;
        } | null;
    };
};
export type CandidateQuestion = (CandidateQuestionBase & ({ kind: 'MCQ' } | { kind: 'CODING' })) | (Omit<CandidateQuestionBase, 'options' | 'samples' | 'languages' | 'answer'> & {
    kind: 'PROJECT';
    options: [];
    samples: [];
    languages: [];
    testCommand: string | null;
    projectFiles: { path: string; role: 'CANDIDATE' | 'VISIBLE_TEST'; content: string; editable: boolean }[];
    answer: { revision: number; optionId: null; codeSubmission: null; projectFiles: { path: string; content: string }[] | null };
});
export type AttemptData = {
    attempt: AttemptReceipt;
    assessment: {
        title: string;
        version: number;
        maximumMarks: string;
        negativeMarking: boolean;
    };
    questions: CandidateQuestion[];
  proctoring?: { enabled: boolean; cameraOptOut: boolean; mode: "OFF" | "BASIC" | "CAMERA" | "CAMERA_SCREEN"; noticeVersion: string | null };
};
