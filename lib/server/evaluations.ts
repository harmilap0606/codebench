import "server-only";
import { randomUUID } from "node:crypto";
import type { Evaluation, Language } from "../contracts";
import { fixtures } from "./problem";
import { read, write } from "./storage";
import { createBatch, pollBatch } from "./judge";
import { grade } from "./grading";
import { ApiError, uuidPattern } from "./http";
type Stored = { owner: string; tokens: string[]; result: Evaluation };
export async function create(owner: string, language: Language, source: string, mode: "run" | "submit") {
  // Local single-process quota only; replace with shared quotas before public deployment.
  const quotaKey = "quota-" + owner; const quota = await read<{ at: number }>(quotaKey);
  if (quota && Date.now() - quota.at < 3000) throw new ApiError(429, "Please wait a few seconds before another run.");
  await write(quotaKey, { at: Date.now() });
  const selected = mode === "run" ? fixtures.filter(f => f.visible) : fixtures;
  const tokens = await createBatch(language, source, selected.map(f => f.input));
  const result: Evaluation = { id: randomUUID(), mode, language, createdAt: new Date().toISOString(), state: "pending", verdict: "In queue", passed: 0, total: selected.length, cases: [] };
  await write("evaluation-" + result.id, { owner, tokens, result } satisfies Stored);
  const history = await read<string[]>("history-" + owner) ?? [];
  await write("history-" + owner, [result.id, ...history].slice(0, 20));
  return result;
}
export async function get(owner: string, id: string, poll = true): Promise<Evaluation> {
  if (!uuidPattern.test(id)) throw new ApiError(404, "Result not found.");
  const record = await read<Stored>("evaluation-" + id);
  if (!record || record.owner !== owner) throw new ApiError(404, "Result not found.");
  if (!poll || record.result.state !== "pending") return record.result;
  if (Date.now() - Date.parse(record.result.createdAt) > 5 * 60 * 1000) {
    record.result = { ...record.result, state: "error", verdict: "Execution expired — no score", cases: [] };
  } else {
    const responses = await pollBatch(record.tokens);
    if (responses.some(r => r.status.id <= 2)) return record.result;
    const selected = record.result.mode === "run" ? fixtures.filter(f => f.visible) : fixtures;
    const cases = responses.map((response, i) => grade(response, selected[i], i));
    const infraError = responses.some(r => r.status.id === 13 || r.status.id === 14 || r.status.id < 3 || r.status.id > 14);
    const passed = cases.filter(c => c.passed).length;
    record.result = { ...record.result, state: infraError ? "error" : "completed", cases: infraError ? [] : cases, passed: infraError ? 0 : passed,
      verdict: infraError ? "Execution service failure — no score" : passed === cases.length ? "Accepted" : cases.find(c => !c.passed)!.verdict };
  }
  await write("evaluation-" + id, record); return record.result;
}
export async function history(owner: string) {
  const ids = await read<string[]>("history-" + owner) ?? [];
  return Promise.all(ids.map(id => get(owner, id, false)));
}
