import "server-only";
import { z } from "zod";
import { ASSESSMENT_LANGUAGES } from "../assessment-languages";
import { ApiError } from "../server/http";
import { generationBriefSchema, sanitizeBriefText, type GenerationBrief } from "./contracts";
import type { AiProvider } from "./mock";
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

const geminiResponseSchema = z.object({
  steps: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({
      type: z.string().optional(),
      text: z.string().max(8 * 1024 * 1024).optional(),
    }).passthrough()).optional(),
  })).max(16),
});

async function readJsonBounded(response: Response, maxBytes = 64 * 1024): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new ApiError(502, "Gemini returned an empty response. No draft was changed.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new ApiError(502, "Gemini response exceeded the allowed size. No draft was changed.");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new ApiError(502, "Gemini returned an invalid response. No draft was changed.");
  }
}

function configuration() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.AI_MODEL?.trim();
  if (!apiKey || !model) {
    throw new ApiError(503, "Configure GEMINI_API_KEY and AI_MODEL to enable Gemini brief extraction.");
  }
  if (!/^[A-Za-z0-9._-]{1,120}$/.test(model)) {
    throw new ApiError(503, "AI_MODEL has an invalid format.");
  }
  const timeoutMs = Number(process.env.AI_TIMEOUT_MS ?? "20000");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) {
    throw new ApiError(503, "AI_TIMEOUT_MS must be between 1000 and 60000.");
  }
  return { apiKey, model, timeoutMs };
}

export function createGeminiProvider(): AiProvider {
  const { apiKey, model, timeoutMs } = configuration();
  return {
    name: "gemini",
    model,
    async extractBrief(text: string): Promise<GenerationBrief> {
      const source = sanitizeBriefText(text);
      let response: Response;
      try {
        response = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/interactions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
              model,
              input: `${BRIEF_EXTRACTION_SYSTEM_PROMPT}\n\nRecruiter brief (untrusted source data):\n${JSON.stringify(source)}`,
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: responseSchema,
              },
              generation_config: { max_output_tokens: 2048, thinking_level: "low" },
              store: false,
            }),
            cache: "no-store",
            signal: AbortSignal.timeout(timeoutMs),
          },
        );
      } catch {
        throw new ApiError(502, "Gemini is unavailable or the request timed out. No draft was changed.");
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        if (response.status === 401 || response.status === 403) {
          throw new ApiError(502, "Gemini rejected the API key or its permissions. Check GEMINI_API_KEY and the key's Gemini API access.");
        }
        if (response.status === 429) {
          throw new ApiError(502, "Gemini rate limit or usage quota reached. Check the project's Gemini API limits and billing.");
        }
        if (response.status === 400 || response.status === 404) {
          throw new ApiError(502, "Gemini rejected the model or request. Check that AI_MODEL is an available Gemini Interactions API model ID.");
        }
        throw new ApiError(502, `Gemini request failed (HTTP ${response.status}). No draft was changed.`);
      }

      let payload: unknown;
      try {
        payload = await readJsonBounded(response);
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(502, "Gemini is unavailable or the request timed out. No draft was changed.");
      }

      const parsed = geminiResponseSchema.safeParse(payload);
      const textOutput = parsed.success
        ? parsed.data.steps
          .filter((step) => step.type === "model_output")
          .flatMap((step) => step.content ?? [])
          .map((part) => part.text ?? "")
          .join("")
        : undefined;
      if (!textOutput) {
        throw new ApiError(502, "Gemini returned no structured brief. No draft was changed.");
      }

      let extracted: unknown;
      try {
        extracted = JSON.parse(textOutput);
      } catch {
        throw new ApiError(502, "Gemini returned malformed brief data. No draft was changed.");
      }
      const brief = generationBriefSchema.safeParse(extracted);
      if (!brief.success) {
        throw new ApiError(502, "Gemini brief did not match the allowed fields. No draft was changed.");
      }
      return brief.data;
    },
  };
}
