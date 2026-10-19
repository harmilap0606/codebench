import { createHash } from "node:crypto";
import { questionSchema, settingsSchema } from "../authoring/contracts";
import type { DraftDTO } from "../authoring/types";
export const POLICY = "reference-validation-v1:trim-end-crlf:weighted-hidden";
export type Profile = {
    python: number;
    javascript: number;
    endpoint: string;
};
export function executionProfile(env: Record<string, string | undefined> = process.env): Profile {
    const endpoint = new URL(env.JUDGE0_URL ?? "");
    if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
        throw new Error("Invalid execution configuration");
    const python = Number(env.JUDGE0_PYTHON_ID), javascript = Number(env.JUDGE0_JAVASCRIPT_ID);
    if (![python, javascript].every(n => Number.isSafeInteger(n) && n > 0) || !env.JUDGE0_AUTH_TOKEN)
        throw new Error("Missing execution configuration");
    return { python, javascript, endpoint: endpoint.toString().replace(/\/$/, "") };
}
function canonical(value: unknown): unknown { if (Array.isArray(value))
    return value.map(canonical); if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)])); return value; }
export function contentDigest(draft: DraftDTO) { const data = structuredClone({ settings: draft.settings, items: draft.items }); data.settings.topicWeights.sort((a, b) => a.topic.localeCompare(b.topic)); for (const item of data.items)
    if (item.question.kind === "CODING")
        item.question.languages.sort((a, b) => a.language.localeCompare(b.language)); return createHash("sha256").update(JSON.stringify(canonical(data))).digest("hex"); }
function cents(value: string) { const [whole, decimal = ""] = value.split("."); return BigInt(whole) * 100n + BigInt(decimal.padEnd(2, "0")); }
export function structuralIssues(draft: DraftDTO): string[] {
    const issues: string[] = [];
    if (!settingsSchema.safeParse(draft.settings).success)
        issues.push("Assessment settings are invalid.");
    if (!draft.items.length || draft.items.length > 20)
        issues.push("Provide 1–20 questions.");
    for (const [i, item] of draft.items.entries()) {
        if (!questionSchema.safeParse(item.question).success) {
            issues.push(`Question ${i + 1} has invalid content or configuration.`);
            continue;
        }
        const q = item.question;
        if (q.kind === "CODING" && q.languages.some(l => !draft.settings.supportedLanguages.includes(l.language)))
            issues.push(`Question ${i + 1} uses a disabled language.`);
        if (!draft.settings.negativeMarking && Number(q.negativePenalty) > 0)
            issues.push(`Question ${i + 1} has a penalty while negative marking is disabled.`);
    }
    if (!issues.length && draft.items.reduce((s, i) => s + cents(i.question.marks), 0n) !== cents(draft.settings.targetMarks))
        issues.push("Question marks must equal target marks.");
    if (draft.items.filter(i => i.question.kind === "MCQ").length !== draft.settings.desiredMcqCount || draft.items.filter(i => i.question.kind === "CODING").length !== draft.settings.desiredCodingCount)
        issues.push("Question counts must match the configured targets.");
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
export function sameProfile(a: unknown, b: Profile) { const x = a as Profile | null; return Boolean(x && x.python === b.python && x.javascript === b.javascript && x.endpoint === b.endpoint); }
export function eligible(v: {
    state: string;
    revision: number;
    digest: string;
    policyVersion: string;
    executionProfile: unknown;
} | null, d: DraftDTO, p: Profile) { return Boolean(v && v.state === "PASSED" && v.revision === d.revision && v.digest === contentDigest(d) && v.policyVersion === POLICY && sameProfile(v.executionProfile, p)); }
export function validationCompletion(states: string[]): "RUNNING" | "UNAVAILABLE" | "FAILED" | "PASSED" {
    if (states.some(s => s === "UNAVAILABLE"))
        return "UNAVAILABLE";
    if (states.some(s => s === "PENDING" || s === "RUNNING"))
        return "RUNNING";
    if (states.some(s => s === "FAILED"))
        return "FAILED";
    return states.every(s => s === "PASSED") ? "PASSED" : "UNAVAILABLE";
}
