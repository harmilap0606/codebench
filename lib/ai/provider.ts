import "server-only";
import { ApiError } from "../server/http";
import { createGeminiProvider } from "./gemini";
import { createOllamaProjectGenerator, createOllamaProvider, extractOllamaProjectBrief, generateCompleteAssessment } from "./ollama";
import { createGroqProjectGenerator, createGroqProvider, extractGroqProjectBrief, generateGroqCompleteAssessment } from "./groq";
import { createMockProvider, type AiProvider } from "./mock";

export function getAiProvider(): AiProvider {
  if (process.env.AI_ENABLED !== "true" || process.env.AI_PROVIDER === "mock") {
    return createMockProvider();
  }
  if (process.env.AI_PROVIDER === "gemini") {
    return createGeminiProvider();
  }
  if (process.env.AI_PROVIDER === "groq") {
    return createGroqProvider();
  }
  if (process.env.AI_PROVIDER === "ollama") {
    return createOllamaProvider();
  }
  throw new ApiError(503, "AI_PROVIDER must be groq, gemini, ollama, or mock.");
}

export function getAssessmentGenerator() {
  if (process.env.AI_ENABLED !== "true") {
    throw new ApiError(503, "Complete assessment generation requires AI_ENABLED=true.");
  }
  if (process.env.AI_PROVIDER === "groq") {
    const provider = createGroqProvider();
    return { provider: provider.name, model: provider.model, generate: generateGroqCompleteAssessment } as const;
  }
  if (process.env.AI_PROVIDER === "ollama") {
    const provider = createOllamaProvider();
    return { provider: provider.name, model: provider.model, generate: generateCompleteAssessment } as const;
  }
  throw new ApiError(503, "Complete assessment generation requires AI_PROVIDER=groq or ollama.");
}

export function getProjectGenerator() {
  if (process.env.AI_ENABLED !== "true") {
    throw new ApiError(503, "Project generation requires AI_ENABLED=true.");
  }
  if (process.env.AI_PROVIDER === "groq") {
    const provider = createGroqProjectGenerator();
    return { provider: provider.name, model: provider.model, generate: provider.generate } as const;
  }
  if (process.env.AI_PROVIDER === "ollama") {
    const provider = createOllamaProjectGenerator();
    return { provider: provider.name, model: provider.model, generate: provider.generate } as const;
  }
  throw new ApiError(503, "Project generation requires AI_PROVIDER=groq or ollama.");
}

export function getProjectBriefExtractor() {
  if (process.env.AI_ENABLED !== "true") {
    throw new ApiError(503, "Project brief extraction requires AI_ENABLED=true.");
  }
  if (process.env.AI_PROVIDER === "groq") {
    const provider = createGroqProvider();
    return { provider: provider.name, model: provider.model, extract: extractGroqProjectBrief } as const;
  }
  if (process.env.AI_PROVIDER === "ollama") {
    const provider = createOllamaProvider();
    return { provider: provider.name, model: provider.model, extract: extractOllamaProjectBrief } as const;
  }
  throw new ApiError(503, "Project brief extraction requires AI_PROVIDER=groq or ollama.");
}
