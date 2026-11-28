import Anthropic from "@anthropic-ai/sdk";
import {
  buildLLMAdapter,
  withRetry,
  type CallOpts,
  type LLMAdapter,
} from "./adapter.js";

export interface AnthropicConfig {
  apiKey: string;
  model?: string;
  retries?: number;
}

// Anthropic's undated alias tracks the current Haiku snapshot.
// Validated end-to-end on claude-haiku-4-5-20251001 — pin that dated snapshot
// with --model or LLM_MODEL if this alias ever stops resolving.
const DEFAULT_MODEL = "claude-haiku-5-5";
const MAX_OUTPUT_TOKENS = 64000;

export function createAnthropicAdapter(config: AnthropicConfig): LLMAdapter {
  // maxRetries: 0 disables the SDK's own retry loop so withRetry() is the only
  // one in play — otherwise a failing call is attempted 3 × 3 = 9 times.
  const client = new Anthropic({ apiKey: config.apiKey, maxRetries: 0 });
  const model = config.model ?? DEFAULT_MODEL;

  const call = (system: string, user: string, opts: CallOpts): Promise<string> =>
    withRetry(
      async () => {
        const requestOpts = opts.timeoutMs ? { timeout: opts.timeoutMs } : undefined;
        const response = await client.messages.create(
          {
            model,
            max_tokens: opts.maxTokens,
            system,
            messages: [{ role: "user", content: user }],
            ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
          },
          requestOpts
        );

        const block = response.content[0];
        if (block.type !== "text") {
          throw new Error("Unexpected response type from Anthropic");
        }
        return block.text;
      },
      { maxRetries: config.retries }
    );

  return buildLLMAdapter({
    name: "anthropic",
    model,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    call,
  });
}
