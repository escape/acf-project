// DeepSeek adapter — OpenAI-compatible chat completions over raw fetch.
//
// DeepSeek exposes POST {baseUrl}/chat/completions with Bearer auth. We use
// global fetch (Node 18+) so no extra SDK dependency is pulled in.
//
// Notes:
// - `deepseek-reasoner` returns both `reasoning_content` and `content`; only
//   `content` is the answer, so we deliberately ignore the former.
// - `response_format: { type: "json_object" }` is only sent when the prompt
//   actually mentions "json" — DeepSeek rejects the request otherwise.
// - Output is capped at 8K tokens; buildLLMAdapter clamps larger requests.

import { buildLLMAdapter, type CallOpts, type LLMAdapter } from "./adapter.js";

export interface DeepSeekConfig {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  retries?: number;
  timeoutMs?: number;
}

const DEFAULT_MODEL = "deepseek-chat";
const DEFAULT_BASE_URL = "https://api.deepseek.com";
const MAX_OUTPUT_TOKENS = 8192;
const DEFAULT_TIMEOUT_MS = 120_000;

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      reasoning_content?: string | null;
    };
    finish_reason?: string;
  }>;
}

export function createDeepSeekAdapter(config: DeepSeekConfig): LLMAdapter {
  const model = config.model ?? DEFAULT_MODEL;
  const baseUrl = (config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  const maxRetries = config.retries ?? 3;
  const defaultTimeout = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const call = async (system: string, user: string, opts: CallOpts): Promise<string> => {
    const wantsJson =
      opts.json === true && /json/i.test(`${system}\n${user}`);

    const body: Record<string, unknown> = {
      model,
      max_tokens: opts.maxTokens,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    };
    if (opts.temperature !== undefined) body.temperature = opts.temperature;
    if (wantsJson) body.response_format = { type: "json_object" };

    let attempt = 0;
    let lastError: unknown;

    while (attempt < maxRetries) {
      try {
        const response = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(opts.timeoutMs ?? defaultTimeout),
        });

        if (!response.ok) {
          const text = await response.text().catch(() => "");
          const err = new Error(
            `DeepSeek API error ${response.status}: ${text.slice(0, 500)}`
          );
          // 402 = insufficient balance, 400/401/403/404 = caller errors: don't retry.
          const retryable = response.status === 429 || response.status >= 500;
          if (!retryable) throw Object.assign(err, { fatal: true });
          throw err;
        }

        const data = (await response.json()) as ChatCompletionResponse;
        const choice = data.choices?.[0];
        const content = choice?.message?.content;

        if (content === undefined || content === null) {
          throw new Error("No content in DeepSeek API response");
        }
        return content;
      } catch (err) {
        lastError = err;
        if ((err as { fatal?: boolean }).fatal) break;
        attempt++;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 1000 * attempt));
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error("DeepSeek call failed after retries");
  };

  return buildLLMAdapter({
    name: "deepseek",
    model,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    call,
  });
}
