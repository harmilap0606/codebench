import "server-only";
import { ApiError } from "../server/http";
import { createGeminiProvider } from "./gemini";
import { createOllamaProvider, generateCompleteAssessment } from "./ollama";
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
