import "server-only";
import { randomUUID } from "node:crypto";
import { readdir, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import type { Evaluation, Language } from "../contracts";
import { PRACTICE_RETENTION_MS } from "../practice-policy";
import { fixtures } from "./problem";
import { read, write } from "./storage";
import { createReferenceExecution, pollCandidateExecution } from "./judge";
import { grade } from "./grading";
import { ApiError, uuidPattern } from "./http";
import { practiceExclusive } from "./practice-access";
type Stored = { owner: string; tokens: string[]; result: Evaluation };
const prefix = "practice-v1-";
let cleanupAfter = 0;
async function cleanup() {
  if (Date.now() < cleanupAfter) return;
  cleanupAfter = Date.now() + 3600000;
  const directory = join(process.cwd(), ".data");
  try {
    for (const name of await readdir(directory)) {
      // Only this patch's files, never assessment or legacy demo data.
      if (!/^practice-v1-(evaluation|history|drafts)-[0-9a-f-]{36}\.json$/i.test(name)) continue;
      const file = join(directory, name);
      try { if (Date.now() - (await stat(file)).mtimeMs > PRACTICE_RETENTION_MS) await unlink(file); }
      catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
    }
  } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
}
export async function create(owner: string, language: Language, source: string, mode: "run" | "submit") {
  if (Buffer.byteLength(source, "utf8") > 32000) throw new ApiError(413, "Practice source exceeds 32,000 bytes.");
  return practiceExclusive("execute:" + owner, async () => {
    await cleanup();
    const old = await history(owner);
    if (old.some(r => r.state === "pending" && Date.now() - Date.parse(r.createdAt) < 300000))
      throw new ApiError(409, "Finish checking your pending practice execution before starting another.");
    const selected = mode === "run" ? fixtures.filter(f => f.visible) : fixtures;
    const languageId = Number(process.env[language === "python" ? "JUDGE0_PYTHON_ID" : "JUDGE0_JAVASCRIPT_ID"]);
    if (!Number.isInteger(languageId) || languageId <= 0) throw new ApiError(503, "Practice language is not configured.");
    const tokens: string[] = [];
    // At most six bounded submissions/request; no unbounded Promise.all fan-out.
    for (const f of selected) tokens.push(await createReferenceExecution({ languageId, source,
      stdin: f.input, cpuTimeMs: 2000, wallTimeMs: 5000, memoryKb: 128000 }));
    const result: Evaluation = { id: randomUUID(), mode, language, createdAt: new Date().toISOString(),
      state: "pending", verdict: "In queue", passed: 0, total: selected.length, cases: [] };
    await write(prefix + "evaluation-" + result.id, { owner, tokens, result } satisfies Stored);
    const ids = (await read<string[]>(prefix + "history-" + owner) ?? []).filter(id => uuidPattern.test(id));
    await write(prefix + "history-" + owner, [result.id, ...ids].slice(0, 20));
    for (const id of ids.slice(19)) {
      try { await unlink(join(process.cwd(), ".data", prefix + "evaluation-" + id + ".json")); }
      catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
    }
    return result;
  });
}
export async function get(owner: string, id: string, poll = true): Promise<Evaluation> {
  if (!uuidPattern.test(id)) throw new ApiError(404, "Result not found.");
  return practiceExclusive("result:" + id, async () => {
    const record = await read<Stored>(prefix + "evaluation-" + id);
    if (!record || record.owner !== owner || Date.now() - Date.parse(record.result.createdAt) > PRACTICE_RETENTION_MS)
      throw new ApiError(404, "Result not found.");
    if (record.result.state !== "pending") return record.result;
    if (Date.now() - Date.parse(record.result.createdAt) > 300000) {
      record.result = { ...record.result, state: "error", verdict: "Execution expired — no score", cases: [] };
    } else {
      if (!poll) return record.result;
      const responses = [];
      for (const token of record.tokens) responses.push(await pollCandidateExecution(token));
      if (responses.some(r => r.status.id <= 2)) return record.result;
      const selected = record.result.mode === "run" ? fixtures.filter(f => f.visible) : fixtures;
      const cases = responses.map((r, i) => grade(r, selected[i], i));
      const infraError = responses.some(r => r.status.id >= 13 || r.status.id < 3);
      const passed = cases.filter(c => c.passed).length;
      record.result = { ...record.result, state: infraError ? "error" : "completed", cases: infraError ? [] : cases,
        passed: infraError ? 0 : passed, verdict: infraError ? "Execution service failure — no score" :
        passed === cases.length ? "Accepted" : cases.find(c => !c.passed)!.verdict };
    }
    await write(prefix + "evaluation-" + id, record);
    return record.result;
  });
}
export async function history(owner: string) {
  const ids = (await read<string[]>(prefix + "history-" + owner) ?? []).filter(id => uuidPattern.test(id)).slice(0, 20);
  const results: Evaluation[] = [];
  for (const id of ids) {
    try { results.push(await get(owner, id, false)); }
    catch (e) { if (!(e instanceof ApiError && e.status === 404)) throw e; }
  }
  return results;
}
