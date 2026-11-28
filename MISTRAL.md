# Using ACF with Mistral API

ACF supports Mistral alongside DeepSeek (the default) and Anthropic (Claude).

## 🔧 Setup

### 1. Install the Mistral SDK

The Mistral SDK is already a dependency. If you need to install it manually:

```bash
npm install @mistralai/mistralai
```

### 2. Set your Mistral API key

ACF does **not** load `.env` files. Export the variables in your shell:

```bash
export LLM_PROVIDER=mistral
export MISTRAL_API_KEY=your_api_key_here
```

Or pass them inline:

```bash
LLM_PROVIDER=mistral MISTRAL_API_KEY=your_key_here node dist/index.js new
```

Or via CLI flags:

```bash
node dist/index.js new --llm-provider mistral --api-key your_key_here
```

## 🚀 Usage

### Using Mistral

```bash
LLM_PROVIDER=mistral MISTRAL_API_KEY=your_key_here node dist/index.js new
```

### Using Anthropic (Claude)

```bash
LLM_PROVIDER=anthropic ANTHROPIC_API_KEY=your_key_here node dist/index.js new
```

## 📊 Model Comparison

| Provider | Default model | Context window | Strengths |
|----------|---------------|----------------|-----------|
| **DeepSeek** (default) | `deepseek-chat` | 64K tokens | Very low cost, strong JSON output |
| **Mistral** | `mistral-large-latest` | 128K tokens | Fast, cost-effective, creative |
| **Anthropic** | `claude-haiku-4-5-20251001` | 200K tokens | Excellent reasoning, structured output |

Override the model with `--model` or `LLM_MODEL`:

```bash
node dist/index.js new --llm-provider mistral --model mistral-medium-latest
```

## 🔄 Switching Between Providers

The provider is chosen from the `LLM_PROVIDER` environment variable:

- `LLM_PROVIDER=deepseek` (default) — DeepSeek
- `LLM_PROVIDER=mistral` — Mistral
- `LLM_PROVIDER=anthropic` — Claude

The `--llm-provider` flag overrides `LLM_PROVIDER` only when passed explicitly.

## 🛠️ Customization

The Mistral adapter lives in `src/adapters/llm/mistral.ts`. The default model is
`mistral-large-latest`; change it there or pass `--model` at runtime.

## 🎯 Benefits of Mistral Integration

1. **Cost-effective alternative** to Anthropic
2. **Fast response times** for iterative creative work
3. **Easy switching** between providers
4. **Same interface** — all existing commands work identically
5. **Future-proof** architecture for adding more providers

## ⚠️ Notes

- Mistral's JSON parsing is slightly different from Claude's, but the shared
  `extractJson()` helper handles both formats.
- Some prompts may need minor adjustments for optimal results with Mistral.
- Always test with your specific use case before production use.
