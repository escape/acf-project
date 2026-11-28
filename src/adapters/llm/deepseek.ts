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

import {
  buildLLMAdapter,
  withRetry,
  type CallOpts,
  type LLMAdapter,
} from "./adapter.js";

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
  const defaultTimeout = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const call = (system: string, user: string, opts: CallOpts): Promise<string> =>
    withRetry(() => callOnce(system, user, opts), { maxRetries: config.retries });

  const callOnce = async (system: string, user: string, opts: CallOpts): Promise<string> => {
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
      // Attach `status` so the shared retry policy can classify the failure:
      // 429/5xx retry, 4xx (401 bad key, 402 no balance, 400 bad request) fail fast.
      throw Object.assign(
        new Error(`DeepSeek API error ${response.status}: ${text.slice(0, 500)}`),
        { status: response.status }
      );
    }

    const data = (await response.json()) as ChatCompletionResponse;
    const choice = data.choices?.[0];
    const content = choice?.message?.content;

    if (content === undefined || content === null) {
      throw new Error("No content in DeepSeek API response");
    }
    return content;
  };

  return buildLLMAdapter({
    name: "deepseek",
    model,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    call,
  });
}
