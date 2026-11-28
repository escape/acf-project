# Using ACF with Claude (Anthropic)

ACF supports Anthropic (Claude) alongside DeepSeek (the default) and Mistral.

The adapter uses the official `@anthropic-ai/sdk`, which is already a dependency.
DeepSeek is the default provider, so Claude must be selected explicitly (below).

## Setup

### 1. Get an API key

Create a key at <https://console.anthropic.com/>.

### 2. Export it

```bash
export LLM_PROVIDER=anthropic
export ANTHROPIC_API_KEY=sk-ant-...
```

> ACF does **not** load `.env` files. Export the variables in your shell, or pass
> them inline (see below).

### 3. Run

```bash
node dist/index.js new
```

Or inline, without exporting:

```bash
LLM_PROVIDER=anthropic ANTHROPIC_API_KEY=sk-ant-... node dist/index.js new
```

Or via CLI flags:

```bash
node dist/index.js new --llm-provider anthropic --api-key sk-ant-...
```

## Models

The default is `claude-haiku-5-5` — fast, cheap, and good enough for all seven
phases. Any Claude model works via `--model` or `LLM_MODEL`:

```bash
node dist/index.js new --llm-provider anthropic --model <claude-model-id>
# or
LLM_MODEL=<claude-model-id> node dist/index.js new
```

> **Tested on `claude-haiku-4-5-20251001`.** That was the default when the seven
> phases were last exercised end-to-end. The current default is the undated
> `claude-haiku-5-5` alias, which tracks the latest Haiku snapshot. If you want
> the exact configuration that was verified, pin the dated ID:
> `--model claude-haiku-4-5-20251001`.

## How the adapter behaves

- **SDK:** `client.messages.create()` — a system prompt plus a single user message.
- **Output cap:** the adapter clamps requests to 64,000 tokens. ACF's Phase 4/5
  prompts ask for 16K, so they pass through unclamped (unlike DeepSeek, which is
  capped at 8K) and stay comfortably inside the model's output limit.
- **JSON mode:** none. Anthropic has no `response_format` equivalent, so structured
  phases rely on the prompt plus the shared `extractJson()` helper, which strips
  markdown fences and surrounding prose.
- **Retries:** 3 attempts with 1s/2s backoff on 429, 5xx, and network errors.
  4xx client errors fail immediately. The SDK's own retry loop is disabled
  (`maxRetries: 0`) so the shared `withRetry()` policy is the only one in play.
- **Timeouts:** 120s per request by default.

## Switching between providers

| `LLM_PROVIDER` | API key variable | Default model |
|---|---|---|
| `deepseek` (default) | `DEEPSEEK_API_KEY` | `deepseek-chat` |
| `mistral` | `MISTRAL_API_KEY` | `mistral-large-latest` |
| `anthropic` | `ANTHROPIC_API_KEY` | `claude-haiku-5-5` |

The `--llm-provider` flag overrides `LLM_PROVIDER` only when it is passed explicitly;
otherwise the environment variable wins.

## Notes

- Claude follows the tight output contracts in `AGENTS.md` closely, so JSON phases
  rarely need recovery — but `extractJson()` handles fences and prose if one drifts.
- A full seven-phase run costs roughly **$0.10–0.20 USD** (measured on
  `claude-haiku-4-5-20251001`).
- Reasoning lenses (`acf lens`) are injected as system-prompt prefixes; Claude
  adopts them more literally than the other providers.
