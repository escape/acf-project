# Using ACF with DeepSeek

ACF supports DeepSeek alongside Mistral and Anthropic (Claude).

DeepSeek is the **default provider** — if `LLM_PROVIDER` is unset and no
`--llm-provider` flag is passed, ACF talks to DeepSeek.

DeepSeek exposes an OpenAI-compatible `chat/completions` endpoint, so the adapter
talks to it over plain `fetch` — **no extra SDK dependency** is required.

## Setup

### 1. Get an API key

Create a key at <https://platform.deepseek.com/api_keys>.

### 2. Export it

```bash
export LLM_PROVIDER=deepseek
export DEEPSEEK_API_KEY=sk-...
```

> ACF does **not** load `.env` files. Export the variables in your shell, or pass
> them inline (see below).

### 3. Run

```bash
node dist/index.js new
```

Or inline, without exporting:

```bash
LLM_PROVIDER=deepseek DEEPSEEK_API_KEY=sk-... node dist/index.js new
```

Or via CLI flags:

```bash
node dist/index.js new --llm-provider deepseek --api-key sk-...
```

## Models

| Model | Notes |
|---|---|
| `deepseek-chat` | **Default.** General chat model (V3 line). Fast, strong at structured JSON. |
| `deepseek-reasoner` | Reasoning model. Emits a `reasoning_content` stream plus the final `content`; ACF reads only `content`. Slower and more expensive. |

Override the model with `--model` or `LLM_MODEL`:

```bash
node dist/index.js new --llm-provider deepseek --model deepseek-reasoner
# or
LLM_MODEL=deepseek-reasoner node dist/index.js new
```

## How the adapter behaves

- **Endpoint:** `POST https://api.deepseek.com/chat/completions`, `Authorization: Bearer <key>`.
- **Output cap:** 8,192 tokens. ACF's Phase 4/5 prompts request 16K, so the shared
  adapter layer clamps them down to 8K automatically — long artifacts are still
  produced, just within DeepSeek's limit.
- **JSON mode:** `response_format: { type: "json_object" }` is sent only when the
  prompt actually contains the word "json" (DeepSeek rejects the request otherwise).
  ACF's prompts already say "JSON", so structured phases use native JSON mode.
- **Retries:** 429 and 5xx responses are retried up to 3 times with backoff.
  4xx client errors (401 bad key, 402 insufficient balance, 400 bad request) fail fast.
  This policy is shared by all three adapters — see `withRetry()` in
  `src/adapters/llm/adapter.ts`.
- **Timeouts:** 120s per request by default.

## Switching between providers

| `LLM_PROVIDER` | API key variable | Default model |
|---|---|---|
| `deepseek` (default) | `DEEPSEEK_API_KEY` | `deepseek-chat` |
| `mistral` | `MISTRAL_API_KEY` | `mistral-large-latest` |
| `anthropic` | `ANTHROPIC_API_KEY` | `claude-haiku-4-5-20251001` |

The `--llm-provider` flag overrides `LLM_PROVIDER` only when it is passed explicitly;
otherwise the environment variable wins.

## Notes

- DeepSeek's JSON output is generally reliable, but the shared `extractJson()`
  helper still strips markdown fences and surrounding prose if a model wraps its output.
- `deepseek-reasoner` can be slow on the long Phase 4/5 prompts; `deepseek-chat`
  is the better default for a full seven-phase run.
