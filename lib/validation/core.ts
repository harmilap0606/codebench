import { createHash } from "node:crypto";
import { questionSchema, settingsSchema } from "../authoring/contracts";
import type { DraftDTO } from "../authoring/types";
import { ASSESSMENT_LANGUAGES, assessmentLanguageCatalog, type AssessmentLanguage } from "../assessment-languages";
import { referenceProjectFiles } from "../project-assessments/reference";
import { parseProjectGrader, projectGraderFormatMessage } from "../project-assessments/grader-spec";
export const POLICY = "reference-validation-v3:multilingual-sql-fixtures:function-harness:trim-end-crlf:weighted-hidden";
export type Profile = {
    languageIds: Partial<Record<AssessmentLanguage, number>>;
    endpoint: string;
};
export type ValidationProfile = Profile | { projectOnly: true };
export function executionProfile(env: Record<string, string | undefined> = process.env): Profile {
    const endpoint = new URL(env.JUDGE0_URL ?? "");
    if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
        throw new Error("Invalid execution configuration");
    if (!env.JUDGE0_AUTH_TOKEN)
        throw new Error("Missing execution configuration");
    const languageIds: Partial<Record<AssessmentLanguage, number>> = {};
    for (const language of ASSESSMENT_LANGUAGES) {
        const rawId = env[assessmentLanguageCatalog[language].judge0Env];
        if (rawId === undefined || rawId.trim() === "") continue;
        const id = Number(rawId);
        if (!Number.isSafeInteger(id) || id <= 0)
            throw new Error("Invalid execution language configuration");
        languageIds[language] = id;
    }
    if (!languageIds.python || !languageIds.javascript)
        throw new Error("Missing execution configuration");
    return { languageIds, endpoint: endpoint.toString().replace(/\/$/, "") };
}
function canonical(value: unknown): unknown { if (Array.isArray(value))
    return value.map(canonical); if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)])); return value; }
export function contentDigest(draft: DraftDTO) { const data = structuredClone({ settings: draft.settings, items: draft.items, projectItems: draft.projectItems ?? [] }); data.settings.topicWeights.sort((a, b) => a.topic.localeCompare(b.topic)); for (const item of data.items)
    if (item.question.kind === "CODING") item.question.languages.sort((a, b) => a.language.localeCompare(b.language));
    data.projectItems.sort((a, b) => a.position - b.position); for (const item of data.projectItems) item.project.files.sort((a, b) => a.path.localeCompare(b.path));
    return createHash("sha256").update(JSON.stringify(canonical(data))).digest("hex"); }
function cents(value: string) { const [whole, decimal = ""] = value.split("."); return BigInt(whole) * 100n + BigInt(decimal.padEnd(2, "0")); }
export function structuralIssues(draft: DraftDTO): string[] {
    const issues: string[] = [];
    if (!settingsSchema.safeParse(draft.settings).success)
        issues.push("Assessment settings are invalid.");
    const projects = draft.projectItems ?? [];
    if (!draft.items.length && !projects.length || draft.items.length + projects.length > 20)
        issues.push("Provide between 1 and 20 questions and project tasks.");
    for (const [i, item] of draft.items.entries()) {
        const parsed = questionSchema.safeParse(item.question);
        if (!parsed.success) {
            const details = parsed.error.issues.flatMap(issue => {
                if (issue.code === "invalid_union") {
                    return issue.errors.flatMap(branch => branch.map(nested => `${nested.path.join(".") || "content"}: ${nested.message}`));
                }
                const [field, languageIndex, property] = issue.path;
                if (field === "languages" && typeof languageIndex === "number" && typeof property === "string") {
                    const language = item.question.kind === "CODING"
                        ? item.question.languages[languageIndex]?.language ?? `language ${languageIndex + 1}`
                        : `language ${languageIndex + 1}`;
                    const label = property === "testHarnessCode" ? "test harness"
                        : property === "starterCode" ? "starter function"
                        : property === "referenceSolution" ? "reference solution"
                        : property;
                    return [`${language} ${label}: ${issue.message}`];
                }
                return [`${issue.path.join(".") || "content"}: ${issue.message}`];
            });
            issues.push(`Question ${i + 1}: ${[...new Set(details)].slice(0, 4).join("; ")}`);
            continue;
        }
        const q = item.question;
        if (q.kind === "CODING" && q.languages.some(l => !draft.settings.supportedLanguages.includes(l.language)))
            issues.push(`Question ${i + 1} uses a disabled language.`);
        if (!draft.settings.negativeMarking && Number(q.negativePenalty) > 0)
            issues.push(`Question ${i + 1} has a penalty while negative marking is disabled.`);
    }
    if (!issues.length && [...draft.items.map(i => i.question.marks), ...projects.map(i => i.marks)].reduce((sum, marks) => sum + cents(marks), 0n) !== cents(draft.settings.targetMarks))
        issues.push("Question marks must equal target marks.");
    if (draft.items.filter(i => i.question.kind === "MCQ").length !== draft.settings.desiredMcqCount || draft.items.filter(i => i.question.kind === "CODING").length !== draft.settings.desiredCodingCount)
        issues.push("Question counts must match the configured targets.");
    for (const item of projects) {
        const files = item.project.files;
        if (!files.some(file => file.role === "CANDIDATE" && file.content.trim())) issues.push(`Project "${item.project.title}" needs non-empty candidate starter files.`);
        if (!files.some(file => file.role === "CANDIDATE" && file.editable)) issues.push(`Project "${item.project.title}" needs at least one editable candidate file.`);
        if (!files.some(file => file.path.toLowerCase() === "readme.md" && file.role === "CANDIDATE" && file.content.trim())) issues.push(`Project "${item.project.title}" needs candidate instructions in README.md.`);
        if (!files.some(file => file.role === "VISIBLE_TEST" && file.content.trim())) issues.push(`Project "${item.project.title}" needs a visible test file.`);
        if (!files.some(file => file.role === "PRIVATE_GRADER" && file.content.trim())) issues.push(`Project "${item.project.title}" needs a non-empty private grader test file.`);
        else {
            const graderFiles = files.filter(file => file.role === "PRIVATE_GRADER" && file.content.trim());
            const graders = graderFiles.map(file => parseProjectGrader(file.content, item.project.runtimeProfileId));
            if (graders.some(grader => !grader)) issues.push(`Project "${item.project.title}": ${projectGraderFormatMessage(item.project.runtimeProfileId)}`);
            else if (graders.reduce((sum, grader) => sum + (grader?.cases.length ?? 0), 0) > 100) issues.push(`Project "${item.project.title}" exceeds the 100 hidden-case execution limit.`);
        }
        if (!files.some(file => file.role === "REFERENCE" && file.content.trim())) issues.push(`Project "${item.project.title}" needs a reference solution.`);
        else {
            try { referenceProjectFiles(files); }
            catch { issues.push(`Project "${item.project.title}" reference files must map unambiguously to editable candidate files.`); }
        }
    }
    if (draft.settings.resultVisibility === "AFTER_CLOSE" && !draft.settings.closesAt)
        issues.push("After-close result visibility requires a closing time.");
    if (!issues.length && draft.settings.topicWeights.length) {
        const configured = new Map(draft.settings.topicWeights.map(t => [t.topic.toLowerCase(), t.percent]));
        const totals = new Map<string, bigint>();
        for (const i of draft.items) {
            const topic = i.question.topic.toLowerCase();
            totals.set(topic, (totals.get(topic) ?? 0n) + cents(i.question.marks));
        }
        const total = [...totals.values()].reduce((a, b) => a + b, 0n);
        if ([...totals.keys()].some(t => !configured.has(t)) || [...configured].some(([t, p]) => (totals.get(t) ?? 0n) * 100n !== total * BigInt(p)))
            issues.push("Topic weight targets must match the actual question marks by topic.");
    }
    return issues;
}
export function validationTasks(draft: DraftDTO) { return draft.items.flatMap(item => { const q = item.question; return q.kind !== "CODING" ? [] : q.languages.flatMap(l => q.tests.map((_, index) => ({ itemId: item.id, language: l.language, testPosition: index + 1 }))); }); }
export function normalizeOutput(text: string) { return text.replace(/\r\n/g, "\n").trimEnd(); }
export function outcome(statusId: number, stdout: string | null, expected: string) {
    if ([13, 14].includes(statusId) || statusId < 1 || statusId > 14)
        return { state: "UNAVAILABLE" as const, verdict: "EXECUTION_INFRASTRUCTURE_ERROR" };
    if ([1, 2].includes(statusId))
        return { state: "RUNNING" as const, verdict: "PENDING" };
    if (statusId === 3)
        return normalizeOutput(stdout ?? "") === normalizeOutput(expected) ? { state: "PASSED" as const, verdict: "MATCHED" } : { state: "FAILED" as const, verdict: "OUTPUT_MISMATCH" };
    const names: Record<number, string> = { 4: "OUTPUT_MISMATCH", 5: "TIME_LIMIT_EXCEEDED", 6: "COMPILATION_ERROR", 7: "RUNTIME_SIGSEGV", 8: "RUNTIME_SIGXFSZ", 9: "RUNTIME_SIGFPE", 10: "RUNTIME_SIGABRT", 11: "RUNTIME_NZEC", 12: "RUNTIME_OTHER" };
    return { state: "FAILED" as const, verdict: names[statusId] ?? "REFERENCE_EXECUTION_FAILED" };
}
export function sameProfile(a: unknown, b: ValidationProfile) {
    if ("projectOnly" in b)
        return Boolean(a && typeof a === "object" && !Array.isArray(a) && (a as { projectOnly?: unknown }).projectOnly === true && Object.keys(a).length === 1);
    if (!a || typeof a !== "object" || Array.isArray(a)) return false;
    const x = a as Partial<Profile>;
    if (!x.languageIds || typeof x.languageIds !== "object" || x.endpoint !== b.endpoint) return false;
    const normalized = (ids: Partial<Record<AssessmentLanguage, number>>) =>
        Object.fromEntries(Object.entries(ids).sort(([left], [right]) => left.localeCompare(right)));
    return JSON.stringify(normalized(x.languageIds)) === JSON.stringify(normalized(b.languageIds));
}
export function eligible(v: {
    state: string;
    revision: number;
    digest: string;
    policyVersion: string;
    executionProfile: unknown;
} | null, d: DraftDTO, p: ValidationProfile) { return Boolean(v && v.state === "PASSED" && v.revision === d.revision && v.digest === contentDigest(d) && v.policyVersion === POLICY && sameProfile(v.executionProfile, p)); }
export function sameValidationContent(v: { revision: number; digest: string }, d: DraftDTO) {
    return v.revision === d.revision && v.digest === contentDigest(d);
}
export function validationCompletion(states: string[]): "RUNNING" | "UNAVAILABLE" | "FAILED" | "PASSED" {
    if (states.some(s => s === "UNAVAILABLE"))
        return "UNAVAILABLE";
    if (states.some(s => s === "PENDING" || s === "RUNNING"))
        return "RUNNING";
    if (states.some(s => s === "FAILED"))
        return "FAILED";
    return states.every(s => s === "PASSED") ? "PASSED" : "UNAVAILABLE";
}
