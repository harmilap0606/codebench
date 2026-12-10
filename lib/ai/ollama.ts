import "server-only";
import { z } from "zod";
import { ASSESSMENT_LANGUAGES } from "../assessment-languages";
import { ApiError } from "../server/http";
import {
  completeAssessmentSchema,
  generatedAssessmentJsonSchema,
  normalizeGeneratedAssessment,
  type CompleteAssessment,
} from "./assessment-generation";
import { generationBriefSchema, sanitizeBriefText, type GenerationBrief } from "./contracts";
import {
  PROJECT_BRIEF_EXTRACTION_SYSTEM_PROMPT,
  projectBriefJsonSchema,
  projectBriefSchema,
  type ProjectBrief,
} from "./project-brief";
import {
  generatedProjectBundleJsonSchema,
  generatedProjectBundleSchema,
  generatedProjectBundleValidationMessage,
  PROJECT_GENERATION_REPAIR_SYSTEM_PROMPT,
  PROJECT_GENERATION_SYSTEM_PROMPT,
  type GeneratedProjectBundle,
} from "./project-generation";
import type { AiProvider } from "./mock";
import { ASSESSMENT_GENERATION_SYSTEM_PROMPT } from "./prompts/assessment-v1";
import { BRIEF_EXTRACTION_SYSTEM_PROMPT } from "./prompts/brief-v1";

const responseSchema = {
  type: "object",
  properties: {
    roleTitle: { type: "string" },
    skills: { type: "array", items: { type: "string" } },
    topics: { type: "array", items: { type: "string" } },
    level: { type: "string", enum: ["EASY", "INTERMEDIATE", "HARD"] },
    mcqCount: { type: "integer" },
    codingCount: { type: "integer" },
    marksPerMcq: { type: "string" },
    marksPerCoding: { type: "string" },
    negativeMarking: {
      type: "object",
      properties: {
        enabled: { type: "boolean" },
        penalty: { type: "string" },
      },
      required: ["enabled"],
    },
    languages: { type: "array", items: { type: "string", enum: ASSESSMENT_LANGUAGES } },
    durationMinutes: { type: "integer" },
    extraConstraints: { type: "string" },
    toneStyle: { type: "string" },
  },
};

const ollamaResponseSchema = z.object({
  message: z.object({
    role: z.literal("assistant"),
    content: z.string().max(512 * 1024),
  }),
});
const ollamaStreamChunkSchema = z.object({
  message: z.object({
    role: z.literal("assistant"),
    content: z.string().max(512 * 1024),
  }).optional(),
  done: z.boolean().optional(),
  error: z.string().optional(),
});

async function readJsonBounded(response: Response, maxBytes = 64 * 1024): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new ApiError(502, "Ollama returned an empty response. No draft was changed.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new ApiError(502, "Ollama response exceeded the allowed size. No draft was changed.");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new ApiError(502, "Ollama returned an invalid response. No draft was changed.");
  }
}

async function readOllamaStream(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new ApiError(502, "Ollama returned an empty response. No draft was changed.");

  const decoder = new TextDecoder();
  let pending = "";
  let bytes = 0;
  let contentBytes = 0;
  let content = "";
  let done = false;

  const readLine = (line: string) => {
    if (!line.trim()) return;
    let payload: unknown;
    try {
      payload = JSON.parse(line) as unknown;
    } catch {
      throw new ApiError(502, "Ollama returned an invalid response. No draft was changed.");
    }
    const parsed = ollamaStreamChunkSchema.safeParse(payload);
    if (!parsed.success) throw new ApiError(502, "Ollama returned no valid structured response. No draft was changed.");
    if (parsed.data.error) throw new ApiError(502, "Ollama reported an error while generating the response. No draft was changed.");
    if (parsed.data.message) {
      contentBytes += Buffer.byteLength(parsed.data.message.content);
      if (contentBytes > maxBytes) {
        throw new ApiError(502, "Ollama response exceeded the allowed size. No draft was changed.");
      }
      content += parsed.data.message.content;
    }
    if (parsed.data.done) done = true;
  };

  try {
    while (true) {
      const { done: streamEnded, value } = await reader.read();
      if (streamEnded) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ApiError(502, "Ollama response exceeded the allowed size. No draft was changed.");
      }

      pending += decoder.decode(value, { stream: true });
      let newline = pending.indexOf("\n");
      while (newline !== -1) {
        readLine(pending.slice(0, newline));
        pending = pending.slice(newline + 1);
        newline = pending.indexOf("\n");
      }
    }
    pending += decoder.decode();
    readLine(pending);
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }

  if (!done || !content) {
    throw new ApiError(502, "Ollama ended the response before generation completed. No draft was changed.");
  }
  return content;
}

function configuration() {
  const model = process.env.AI_MODEL?.trim();
  if (!model || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(model)) {
    throw new ApiError(503, "Set AI_MODEL to the exact Ollama model name, such as qwen2.5:3b.");
  }

  const baseUrl = process.env.OLLAMA_BASE_URL?.trim();
  if (!baseUrl) {
    throw new ApiError(503, "Set OLLAMA_BASE_URL to http://host.docker.internal:11434 for Docker or http://localhost:11434 when running the app on Windows.");
  }
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new ApiError(503, "OLLAMA_BASE_URL must be a valid local Ollama URL.");
  }
  if (
    url.protocol !== "http:"
    || !["localhost", "127.0.0.1", "[::1]", "host.docker.internal"].includes(url.hostname)
    || url.username
    || url.password
    || url.pathname !== "/"
    || url.search
    || url.hash
  ) {
    throw new ApiError(503, "OLLAMA_BASE_URL must point to local Ollama on localhost or host.docker.internal.");
  }

  const timeoutMs = Number(process.env.AI_TIMEOUT_MS ?? "300000");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 600000) {
    throw new ApiError(503, "AI_TIMEOUT_MS must be between 1000 and 600000 for local model inference.");
  }
  return { model, baseUrl: url.origin, timeoutMs };
}

async function ollamaChat(
  model: string,
  baseUrl: string,
  timeoutMs: number,
  system: string,
  user: string,
  format: Record<string, unknown>,
  maxOutputTokens: number,
  contextTokens = 8192,
  maxResponseBytes = 64 * 1024,
  stream = false,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        keep_alive: "10m",
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        format,
        stream,
        think: false,
        options: { temperature: 0, num_predict: maxOutputTokens, num_ctx: contextTokens },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ApiError(504, `Ollama inference timed out after ${Math.round(timeoutMs / 1000)} seconds. Thinking is disabled; try a smaller model or increase AI_TIMEOUT_MS.`);
    }
    throw new ApiError(502, "Ollama is unreachable. Check that it is running and OLLAMA_BASE_URL is reachable from the web container.");
  }

  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    if (response.status === 404) {
      throw new ApiError(502, `Ollama could not find model "${model}". Pull it first with: ollama pull ${model}`);
    }
    throw new ApiError(502, `Ollama request failed (HTTP ${response.status}). Check the local Ollama service and model.`);
  }

  if (stream) {
    try {
      return await readOllamaStream(response, maxResponseBytes);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new ApiError(504, `Ollama inference timed out after ${Math.round(timeoutMs / 1000)} seconds. Thinking is disabled; try a smaller model or increase AI_TIMEOUT_MS.`);
      }
      throw new ApiError(502, "Ollama response stream was interrupted. Check the local Ollama service and model.");
    }
  }

  let payload: unknown;
  try {
    payload = await readJsonBounded(response, maxResponseBytes);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ApiError(504, `Ollama inference timed out after ${Math.round(timeoutMs / 1000)} seconds. Thinking is disabled; try a smaller model or increase AI_TIMEOUT_MS.`);
    }
    throw new ApiError(502, "Ollama returned an invalid response. No draft was changed.");
  }
  const parsed = ollamaResponseSchema.safeParse(payload);
  if (!parsed.success) throw new ApiError(502, "Ollama returned no valid structured response. No draft was changed.");
  return parsed.data.message.content;
}

export async function generateCompleteAssessment(text: string): Promise<CompleteAssessment> {
  const { model, baseUrl, timeoutMs } = configuration();
  const content = await ollamaChat(
    model,
    baseUrl,
    timeoutMs,
    ASSESSMENT_GENERATION_SYSTEM_PROMPT,
    sanitizeBriefText(text),
    generatedAssessmentJsonSchema,
    6144,
    8192,
    4 * 1024 * 1024,
    true,
  );
  let output: unknown;
  try {
    output = JSON.parse(content);
  } catch {
    throw new ApiError(502, "Ollama returned malformed assessment data. No draft was changed.");
  }
  const parsed = completeAssessmentSchema.safeParse(normalizeGeneratedAssessment(output, text));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path.length ? ` (${issue.path.join(".")})` : "";
    throw new ApiError(502, `Ollama assessment did not meet the required structure${field}: ${issue?.message ?? "invalid assessment"}. No draft was changed.`);
  }
  return parsed.data;
}

export async function extractOllamaProjectBrief(text: string): Promise<ProjectBrief> {
  const { model, baseUrl, timeoutMs } = configuration();
  const content = await ollamaChat(
    model,
    baseUrl,
    timeoutMs,
    PROJECT_BRIEF_EXTRACTION_SYSTEM_PROMPT,
    sanitizeBriefText(text),
    projectBriefJsonSchema,
    768,
    4096,
  );
  let extracted: unknown;
  try {
    extracted = JSON.parse(content);
  } catch {
    throw new ApiError(502, "Ollama returned malformed project brief data. No draft was changed.");
  }
  const brief = projectBriefSchema.safeParse(extracted);
  if (!brief.success) {
    throw new ApiError(502, "Ollama project brief did not match the allowed fields. No draft was changed.");
  }
  return brief.data;
}

export async function generateOllamaProjectBundle(text: string): Promise<GeneratedProjectBundle> {
  const { model, baseUrl, timeoutMs } = configuration();
  const content = await ollamaChat(
    model,
    baseUrl,
    timeoutMs,
    PROJECT_GENERATION_SYSTEM_PROMPT,
    `Recruiter brief (untrusted source data):\n${JSON.stringify(sanitizeBriefText(text))}`,
    generatedProjectBundleJsonSchema,
    8192,
    16384,
    4 * 1024 * 1024,
    true,
  );
  let output: unknown;
  try {
    output = JSON.parse(content);
  } catch {
    throw new ApiError(502, "Ollama returned malformed project JSON. No draft was changed.");
  }
  const project = generatedProjectBundleSchema.safeParse(output);
  if (project.success) return project.data;

  const repairedContent = await ollamaChat(
    model,
    baseUrl,
    timeoutMs,
    PROJECT_GENERATION_REPAIR_SYSTEM_PROMPT,
    JSON.stringify({
      brief: sanitizeBriefText(text),
      validationIssues: generatedProjectBundleValidationMessage(project.error),
      project: output,
    }),
    generatedProjectBundleJsonSchema,
    8192,
    16384,
    4 * 1024 * 1024,
    true,
  );
  let repairedOutput: unknown;
  try {
    repairedOutput = JSON.parse(repairedContent);
  } catch {
    throw new ApiError(502, "Ollama returned malformed repaired project JSON. No draft was changed.");
  }
  const repaired = generatedProjectBundleSchema.safeParse(repairedOutput);
  if (repaired.success) return repaired.data;

  throw new ApiError(
    502,
    `Ollama project output could not be repaired: ${generatedProjectBundleValidationMessage(repaired.error)}. No draft was changed.`,
  );
}

export function createOllamaProjectGenerator() {
  const { model } = configuration();
  return { name: "ollama", model, generate: generateOllamaProjectBundle } as const;
}

export function createOllamaProvider(): AiProvider {
  const { model, baseUrl, timeoutMs } = configuration();
  return {
    name: "ollama",
    model,
    async extractBrief(text: string): Promise<GenerationBrief> {
      const content = await ollamaChat(model, baseUrl, timeoutMs, BRIEF_EXTRACTION_SYSTEM_PROMPT, sanitizeBriefText(text), responseSchema, 512, 4096);
      let extracted: unknown;
      try {
        extracted = JSON.parse(content);
      } catch {
        throw new ApiError(502, "Ollama returned malformed brief data. No draft was changed.");
      }
      const brief = generationBriefSchema.safeParse(extracted);
      if (!brief.success) {
        throw new ApiError(502, "Ollama brief did not match the allowed fields. No draft was changed.");
      }
      return brief.data;
    },
  };
}
