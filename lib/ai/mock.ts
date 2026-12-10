import type { GenerationBrief } from "./contracts";

export type AiProviderName = "gemini" | "groq" | "ollama" | "mock";

export interface AiProvider {
  readonly name: AiProviderName;
  readonly model: string;
  extractBrief(text: string): Promise<GenerationBrief>;
}

export function createMockProvider(fixture: GenerationBrief = {}) : AiProvider {
  return {
    name: "mock",
    model: "deterministic-empty-v1",
    async extractBrief() {
      return fixture;
    },
  };
}
