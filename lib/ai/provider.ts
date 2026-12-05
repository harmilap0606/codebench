import "server-only";
import { ApiError } from "../server/http";
import { createGeminiProvider } from "./gemini";
import { createOllamaProjectGenerator, createOllamaProvider, extractOllamaProjectBrief, generateCompleteAssessment } from "./ollama";
import { createMockProvider, type AiProvider } from "./mock";

export function getAiProvider(): AiProvider {
  if (process.env.AI_ENABLED !== "true" || process.env.AI_PROVIDER === "mock") {
    return createMockProvider();
  }
  if (process.env.AI_PROVIDER === "gemini") {
    return createGeminiProvider();
  }
  if (process.env.AI_PROVIDER === "ollama") {
    return createOllamaProvider();
  }
  throw new ApiError(503, "AI_PROVIDER must be gemini, ollama, or mock.");
}

export function getAssessmentGenerator() {
  if (process.env.AI_ENABLED !== "true" || process.env.AI_PROVIDER !== "ollama") {
    throw new ApiError(503, "Complete assessment generation currently requires AI_ENABLED=true and AI_PROVIDER=ollama.");
  }
  const provider = createOllamaProvider();
  return {
    provider: provider.name,
    model: provider.model,
    generate: generateCompleteAssessment,
  } as const;
}

export function getProjectGenerator() {
  if (process.env.AI_ENABLED !== "true" || process.env.AI_PROVIDER !== "ollama") {
    throw new ApiError(503, "Project generation requires AI_ENABLED=true and AI_PROVIDER=ollama.");
  }
  const provider = createOllamaProjectGenerator();
  return { provider: provider.name, model: provider.model, generate: provider.generate } as const;
}

export function getOllamaProjectBriefExtractor() {
  if (process.env.AI_ENABLED !== "true" || process.env.AI_PROVIDER !== "ollama") {
    throw new ApiError(503, "Project brief extraction requires AI_ENABLED=true and AI_PROVIDER=ollama.");
  }
  const provider = createOllamaProvider();
  return {
    provider: provider.name,
    model: provider.model,
    extract: extractOllamaProjectBrief,
  } as const;
}
