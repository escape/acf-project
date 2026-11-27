import type { LLMAdapter } from "./adapter.js";
import { createAnthropicAdapter } from "./anthropic.js";
import { createMistralAdapter } from "./mistral.js";
import { createDeepSeekAdapter } from "./deepseek.js";

export type ProviderName = "anthropic" | "mistral" | "deepseek";

export const PROVIDER_NAMES: readonly ProviderName[] = ["anthropic", "mistral", "deepseek"];

// Environment variable that holds the API key for each provider.
export const PROVIDER_ENV: Record<ProviderName, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  mistral: "MISTRAL_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
};

export interface ProviderConfig {
  provider: ProviderName;
  apiKey: string;
  model?: string;
}

export function isProviderName(value: string): value is ProviderName {
  return (PROVIDER_NAMES as readonly string[]).includes(value);
}

export function createLLM(config: ProviderConfig): LLMAdapter {
  switch (config.provider) {
    case "anthropic":
      return createAnthropicAdapter({ apiKey: config.apiKey, model: config.model });
    case "mistral":
      return createMistralAdapter({ apiKey: config.apiKey, model: config.model });
    case "deepseek":
      return createDeepSeekAdapter({ apiKey: config.apiKey, model: config.model });
    default: {
      const _exhaustive: never = config.provider;
      throw new Error(`Unknown LLM provider: ${_exhaustive}`);
    }
  }
}
