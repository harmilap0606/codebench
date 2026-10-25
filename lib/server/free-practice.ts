import "server-only";
import { readdir, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Language } from "../contracts";
import { PRACTICE_RETENTION_MS } from "../practice-policy";
import { read, write } from "./storage";
import { createReferenceExecution, pollCandidateExecution } from "./judge";
import { ApiError, uuidPattern } from "./http";
import { practiceExclusive } from "./practice-access";

type FreePracticeRun = {
  id: string;
  createdAt: string;
  state: "pending" | "completed" | "error";
  status: string;
  stdout: string;
  diagnostic: string;
  time: string | null;
  memory: number | null;
};

type StoredRun = { owner: string; token: string; result: FreePracticeRun };
const prefix = "practice-v1-free-run-";
let cleanupAfter = 0;

async function cleanup() {
  if (Date.now() < cleanupAfter) return;
  cleanupAfter = Date.now() + 3600000;
  const directory = join(process.cwd(), ".data");
  try {
    for (const name of await readdir(directory)) {
      if (!/^practice-v1-free-run-[0-9a-f-]{36}\.json$/i.test(name)) continue;
      try {
        if (Date.now() - (await stat(join(directory, name))).mtimeMs > PRACTICE_RETENTION_MS) {
          await unlink(join(directory, name));
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function createFreePracticeRun(owner: string, input: { language: Language; source: string; stdin: string }) {
  if (Buffer.byteLength(input.source, "utf8") > 32000) throw new ApiError(413, "Practice source exceeds 32,000 bytes.");
  if (Buffer.byteLength(input.stdin, "utf8") > 8192) throw new ApiError(413, "Practice input exceeds 8,192 bytes.");

  return practiceExclusive(`free-execute:${owner}`, async () => {
    await cleanup();
    const languageId = Number(process.env[input.language === "python" ? "JUDGE0_PYTHON_ID" : "JUDGE0_JAVASCRIPT_ID"]);
    if (!Number.isInteger(languageId) || languageId <= 0) throw new ApiError(503, "Practice language is not configured.");
    const history = (await read<string[]>(`practice-v1-free-history-${owner}`) ?? []).filter(id => uuidPattern.test(id));
    for (const id of history.slice(0, 20)) {
      const previous = await read<StoredRun>(prefix + id);
      if (previous?.owner === owner && previous.result.state === "pending" &&
          Date.now() - Date.parse(previous.result.createdAt) < 300000) {
        throw new ApiError(409, "Wait for the current code run to finish before starting another.");
      }
    }

    const token = await createReferenceExecution({
      languageId,
      source: input.source,
      stdin: input.stdin,
      cpuTimeMs: 2000,
      wallTimeMs: 5000,
      memoryKb: 128000,
    });
    const id = randomUUID();
    const result: FreePracticeRun = {
      id,
      createdAt: new Date().toISOString(),
      state: "pending",
      status: "In queue",
      stdout: "",
      diagnostic: "",
      time: null,
      memory: null,
    };
    await write(prefix + id, { owner, token, result } satisfies StoredRun);
    await write(`practice-v1-free-history-${owner}`, [id, ...history.filter(value => value !== id)].slice(0, 20));
    return result;
  });
}

export async function getFreePracticeRun(owner: string, id: string): Promise<FreePracticeRun> {
  if (!uuidPattern.test(id)) throw new ApiError(404, "Run not found.");
  return practiceExclusive(`free-result:${id}`, async () => {
    const stored = await read<StoredRun>(prefix + id);
    if (!stored || stored.owner !== owner || Date.now() - Date.parse(stored.result.createdAt) > PRACTICE_RETENTION_MS) {
      throw new ApiError(404, "Run not found.");
    }
    if (stored.result.state !== "pending") return stored.result;

    if (Date.now() - Date.parse(stored.result.createdAt) > 300000) {
      stored.result = { ...stored.result, state: "error", status: "Execution expired", diagnostic: "The execution provider did not finish in time." };
    } else {
      const response = await pollCandidateExecution(stored.token);
      if (response.status.id <= 2) {
        stored.result = { ...stored.result, status: response.status.description };
      } else {
        stored.result = {
          ...stored.result,
          state: response.status.id >= 13 ? "error" : "completed",
          status: response.status.description,
          stdout: response.stdout.slice(0, 32000),
          diagnostic: response.diagnostic.slice(0, 8000),
          time: response.time,
          memory: response.memory,
        };
      }
    }
    await write(prefix + id, stored);
    return stored.result;
  });
}
