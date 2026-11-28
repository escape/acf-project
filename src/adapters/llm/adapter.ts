// LLM adapter interface and shared helpers.
//
// Concrete provider adapters (anthropic.ts, mistral.ts, …) compose with
// buildLLMAdapter() so callJson() / JSON extraction / token clamping live in
// one place and providers only have to implement raw `call`.

export interface CallOpts {
  maxTokens: number;
  timeoutMs?: number;
  temperature?: number;
  // Set by callJson(); providers that support a native JSON mode may use it.
  json?: boolean;
}

export interface LLMAdapter {
  readonly name: string;          // e.g. "anthropic"
  readonly model: string;         // e.g. "claude-haiku-4-5-20251001"
  readonly maxOutputTokens: number;
  call(systemPrompt: string, userPrompt: string, opts: CallOpts): Promise<string>;
  callJson<T>(systemPrompt: string, userPrompt: string, opts: CallOpts): Promise<T>;
}

export interface BuildAdapterArgs {
  name: string;
  model: string;
  maxOutputTokens: number;
  call: (systemPrompt: string, userPrompt: string, opts: CallOpts) => Promise<string>;
}

export function buildLLMAdapter(args: BuildAdapterArgs): LLMAdapter {
  const clamp = (opts: CallOpts): CallOpts => ({
    ...opts,
    maxTokens: Math.min(opts.maxTokens, args.maxOutputTokens),
  });

  const call = (system: string, user: string, opts: CallOpts) =>
    args.call(system, user, clamp(opts));

  return {
    name: args.name,
    model: args.model,
    maxOutputTokens: args.maxOutputTokens,
    call,
    async callJson<T>(system: string, user: string, opts: CallOpts): Promise<T> {
      const raw = await call(system, user, { ...opts, json: true });
      const jsonStr = extractJson(raw);
      try {
        return JSON.parse(jsonStr) as T;
      } catch {
        throw new Error(`${args.name} returned invalid JSON:\n${raw}`);
      }
    },
  };
}

// ── Retry policy ─────────────────────────────────────────────────────────────
//
// Shared by every provider so behaviour is identical across adapters.
//
// Retrying costs no tokens: a rejected request never reaches the model, so a
// failed attempt bills nothing. We therefore retry anything that could plausibly
// succeed on a second try — rate limits, server errors, network faults, timeouts
// — and fail fast only on 4xx client errors, which are deterministic (a bad key
// will still be a bad key three seconds later).

export const DEFAULT_MAX_RETRIES = 3;

export interface RetryOptions {
  maxRetries?: number;
  // Base delay in ms; attempt N waits baseDelayMs * N (1s, 2s, 3s…).
  baseDelayMs?: number;
}

// Providers surface HTTP failures differently (SDK error classes, raw fetch
// responses), so we probe for a numeric `status` rather than matching classes.
export function isRetryableError(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status === "number") {
    return status === 429 || status >= 500;
  }
  // No HTTP status: network failure, DNS error, timeout, malformed response.
  return true;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  opts: RetryOptions = {}
): Promise<T> {
  const maxRetries = opts.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseDelayMs = opts.baseDelayMs ?? 1000;

  let attempt = 0;
  let lastError: unknown;

  while (attempt < maxRetries) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isRetryableError(err)) break;
      attempt++;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, baseDelayMs * attempt));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("LLM call failed after retries");
}

export function extractJson(raw: string): string {
  const text = raw.trim();

  // 1. Whole response is valid JSON
  if (isValidJson(text)) return text;

  // 2. Strip markdown code fences (```json ... ```) if present
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    const inner = fenced[1].trim();
    if (isValidJson(inner)) return inner;
  }

  // 3. Balanced-bracket scan from the first opener. We try every candidate
  //    opener (not just the first) because prose can contain stray brackets
  //    before the real payload, and we return the first *valid* JSON value.
  for (let start = 0; start < text.length; start++) {
    const ch = text[start];
    if (ch !== "{" && ch !== "[") continue;
    const candidate = scanBalanced(text, start);
    if (candidate !== null && isValidJson(candidate)) return candidate;
  }

  // 4. Fallback: return the original text so the caller's JSON.parse throws
  //    with the full raw response for debugging.
  return text;
}

function isValidJson(s: string): boolean {
  try { JSON.parse(s); return true; } catch { return false; }
}

// Returns the balanced substring starting at `start` (an opener), or null if
// the brackets never balance (e.g. truncated output).
function scanBalanced(text: string, start: number): string | null {
  const opener = text[start];
  const closer = opener === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escape) { escape = false; continue; }
    if (ch === "\\" && inString) { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === opener) depth++;
    if (ch === closer) {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }

  return null;
}
