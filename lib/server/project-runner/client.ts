import "server-only";
import { createHash } from "node:crypto";

import {
  projectRunReceiptSchema,
  projectRunRequestSchema,
  projectRunResultSchema,
  type ProjectRunReceipt,
  type ProjectRunRequest,
  type ProjectRunResult,
} from "@/lib/project-assessments/runner-contract";
import { activeProjectRuntimeProfile } from "@/lib/project-assessments/runtime-profiles";
import { projectSubmissionDigest } from "@/lib/server/project-assessments/digest";
import { ApiError } from "@/lib/server/http";
import type { CandidateTerminalOwner } from "@/lib/server/project-assessments/candidate-terminal";

const MAX_RESPONSE_BYTES = 1_048_576;
const MAX_REQUEST_BYTES = 64 * 1024 * 1024;

function runnerConfig() {
  const configuredUrl = process.env.PROJECT_RUNNER_URL;
  const token = process.env.PROJECT_RUNNER_TOKEN;
  if (!configuredUrl || !token || token.length < 32) {
    throw new ApiError(503, "Isolated project execution is not configured.");
  }

  let url: URL;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw new ApiError(503, "Invalid isolated project execution configuration.");
  }
  const localDevelopment =
    process.env.NODE_ENV !== "production" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    (url.protocol !== "https:" && !localDevelopment) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new ApiError(503, "Isolated project execution must use an approved HTTPS endpoint.");
  }
  return { base: url.toString().replace(/\/$/, ""), token };
}

async function readJson(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new ApiError(502, "Execution service returned an empty response.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new ApiError(502, "Execution service response exceeded its size limit.");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new ApiError(502, "Execution service returned an invalid response.");
  }
}

async function request(path: string, init: RequestInit = {}, failures?: Record<number, string>) {
  const { base, token } = runnerConfig();
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      cache: "no-store",
      // Do not forward the internal bearer token through an HTTP redirect.
      redirect: "error",
      signal: init.signal ?? AbortSignal.timeout(10_000),
    });
  } catch {
    throw new ApiError(503, "Isolated project execution service is unavailable.");
  }
  if (!response.ok) {
    // Do not relay the runner response body: it can contain infrastructure details.
    const message = failures?.[response.status];
    throw new ApiError(message ? response.status : 502, message ?? "Isolated project execution could not accept the job.");
  }
  return readJson(response);
}

export async function submitProjectRun(
  rawRequest: ProjectRunRequest,
): Promise<ProjectRunReceipt> {
  const parsedRequest = projectRunRequestSchema.safeParse(rawRequest);
  if (!parsedRequest.success)
    throw new ApiError(400, "Project execution request is invalid.");
  const payload = parsedRequest.data;
  const canonicalFiles = [...payload.candidateFiles].sort((a, b) =>
    a.path.localeCompare(b.path),
  );
  const canonicalGraderFiles = [...payload.privateGraderFiles].sort((a, b) =>
    a.path.localeCompare(b.path),
  );
  for (const file of [...canonicalFiles, ...canonicalGraderFiles]) {
    const digest = createHash("sha256").update(file.content, "utf8").digest("hex");
    if (digest !== file.sha256)
      throw new ApiError(409, "Project submission content failed its integrity check.");
  }
  const submissionDigest = projectSubmissionDigest(canonicalFiles);
  if (submissionDigest !== payload.submissionDigest)
    throw new ApiError(409, "Project submission digest does not match its saved revision.");
  const privateTestDigest = projectSubmissionDigest(canonicalGraderFiles);
  if (privateTestDigest !== payload.privateTestDigest)
    throw new ApiError(409, "Private grader content failed its integrity check.");
  const profile = activeProjectRuntimeProfile(payload.runtimeProfileId);
  if (
    profile.status !== "ENABLED" ||
    !profile.imageDigest ||
    profile.imageDigest !== payload.imageDigest
  ) {
    throw new ApiError(503, "The selected project runtime is not enabled for grading.");
  }

  const body = JSON.stringify(payload);
  if (Buffer.byteLength(body, "utf8") > MAX_REQUEST_BYTES) {
    throw new ApiError(413, "Project runtime request exceeds its size limit.");
  }
  const value = await request("/v1/runs", {
    method: "POST",
    headers: { "Idempotency-Key": payload.requestId },
    body,
  });
  const parsed = projectRunReceiptSchema.safeParse(value);
  if (!parsed.success)
    throw new ApiError(502, "Execution service returned an invalid job receipt.");
  return parsed.data;
}

export async function getProjectRun(id: string): Promise<ProjectRunResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new ApiError(400, "Invalid execution job ID.");
  }
  const value = await request(`/v1/runs/${encodeURIComponent(id)}`);
  const parsed = projectRunResultSchema.safeParse(value);
  if (!parsed.success || parsed.data.id !== id)
    throw new ApiError(502, "Execution service returned an invalid job result.");
  return parsed.data;
}

function terminalHeaders(owner: CandidateTerminalOwner) {
  return {
    "X-CodeBench-User": owner.userId,
    "X-CodeBench-Attempt": owner.attemptId,
    "X-CodeBench-Project": owner.projectItemId,
  };
}

export async function startProjectTerminal(input: {
  sessionId: string;
  owner: CandidateTerminalOwner;
  runtimeProfileId: string;
  imageDigest: string;
  remainingMs: number;
  files: { path: string; content: string; sha256: string }[];
}) {
  if (!/^[0-9a-f-]{36}$/i.test(input.sessionId)) throw new ApiError(400, "Invalid terminal session ID.");
  const runtime = activeProjectRuntimeProfile(input.runtimeProfileId);
  if (runtime.status !== "ENABLED" || runtime.imageDigest !== input.imageDigest) {
    throw new ApiError(503, "The selected project runtime is not enabled for terminal sessions.");
  }
  const payload = { ...input, schemaVersion: 1 };
  if (Buffer.byteLength(JSON.stringify(payload), "utf8") > MAX_REQUEST_BYTES) {
    throw new ApiError(413, "Project terminal files exceed the runtime request limit.");
  }
  const value = await request("/v1/terminals", {
    method: "POST",
    headers: terminalHeaders(input.owner),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60_000),
  }, {
    409: "A terminal session is already active for this project. Close it before starting another.",
    429: "The runner is at its live-terminal capacity. Retry in a moment.",
    503: "The isolated runner is unavailable. No code was executed.",
  });
  if (!value || typeof value !== "object" || (value as { id?: unknown }).id !== input.sessionId) {
    throw new ApiError(502, "Execution service returned an invalid terminal session.");
  }
  return { id: input.sessionId };
}

export async function openProjectTerminalEvents(
  id: string,
  owner: CandidateTerminalOwner,
  signal?: AbortSignal,
) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(400, "Invalid terminal session ID.");
  const { base, token } = runnerConfig();
  let response: Response;
  try {
    response = await fetch(`${base}/v1/terminals/${encodeURIComponent(id)}/events`, {
      headers: { Accept: "text/event-stream", Authorization: `Bearer ${token}`, ...terminalHeaders(owner) },
      cache: "no-store",
      redirect: "error",
      signal,
    });
  } catch {
    throw new ApiError(503, "Isolated project terminal is unavailable.");
  }
  if (!response.ok || !response.body) throw new ApiError(502, "Execution service could not stream terminal output.");
  return response;
}

export async function writeProjectTerminalInput(id: string, owner: CandidateTerminalOwner, text: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id) || Buffer.byteLength(text, "utf8") < 1 || Buffer.byteLength(text, "utf8") > 4096) {
    throw new ApiError(400, "Terminal input is invalid or too long.");
  }
  return request(`/v1/terminals/${encodeURIComponent(id)}/input`, {
    method: "POST",
    headers: terminalHeaders(owner),
    body: JSON.stringify({ text }),
  });
}

export async function stopProjectTerminal(id: string, owner: CandidateTerminalOwner) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(400, "Invalid terminal session ID.");
  return request(`/v1/terminals/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: terminalHeaders(owner),
  });
}
