// Smoke tests for the DeepSeek adapter. Run with: npm test
// Uses node:test + a mocked global fetch — no network, no extra dependencies.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createDeepSeekAdapter } from "../src/adapters/llm/deepseek.js";

interface Captured {
  url: string;
  body: Record<string, unknown>;
  headers: Record<string, string>;
}

function mockFetch(
  handler: (call: Captured, attempt: number) => Response | Promise<Response>
): { calls: Captured[]; restore: () => void } {
  const original = globalThis.fetch;
  const calls: Captured[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const captured: Captured = {
      url: String(input),
      body: JSON.parse(String(init?.body ?? "{}")),
      headers: (init?.headers ?? {}) as Record<string, string>,
    };
    calls.push(captured);
    return handler(captured, calls.length);
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = original; } };
}

function ok(content: string): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

test("sends Bearer auth to the chat completions endpoint", async () => {
  const m = mockFetch(() => ok("hello"));
  try {
    const adapter = createDeepSeekAdapter({ apiKey: "sk-test" });
    const out = await adapter.call("sys", "user", { maxTokens: 100 });
    assert.equal(out, "hello");
    assert.equal(m.calls[0].url, "https://api.deepseek.com/chat/completions");
    assert.equal(m.calls[0].headers.Authorization, "Bearer sk-test");
    assert.equal(m.calls[0].body.model, "deepseek-chat");
  } finally {
    m.restore();
  }
});

test("clamps max_tokens to the 8K output cap", async () => {
  const m = mockFetch(() => ok("x"));
  try {
    const adapter = createDeepSeekAdapter({ apiKey: "k" });
    await adapter.call("s", "u", { maxTokens: 16384 });
    assert.equal(m.calls[0].body.max_tokens, 8192);
  } finally {
    m.restore();
  }
});

test("ignores reasoning_content and returns only content", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { reasoning_content: "thinking...", content: "answer" } }],
      }),
      { status: 200 }
    )) as typeof fetch;
  try {
    const adapter = createDeepSeekAdapter({ apiKey: "k" });
    assert.equal(await adapter.call("s", "u", { maxTokens: 10 }), "answer");
  } finally {
    globalThis.fetch = original;
  }
});

test("callJson enables response_format only when the prompt mentions json", async () => {
  const m = mockFetch(() => ok('{"a":1}'));
  try {
    const adapter = createDeepSeekAdapter({ apiKey: "k" });
    const parsed = await adapter.callJson<{ a: number }>(
      "Return JSON.",
      "give me json",
      { maxTokens: 50 }
    );
    assert.deepEqual(parsed, { a: 1 });
    assert.deepEqual(m.calls[0].body.response_format, { type: "json_object" });
  } finally {
    m.restore();
  }
});

test("callJson omits response_format when the prompt never says json", async () => {
  const m = mockFetch(() => ok('{"a":1}'));
  try {
    const adapter = createDeepSeekAdapter({ apiKey: "k" });
    await adapter.callJson("plain", "plain", { maxTokens: 50 });
    assert.equal(m.calls[0].body.response_format, undefined);
  } finally {
    m.restore();
  }
});

test("retries on 429 then succeeds", async () => {
  const m = mockFetch((_c, attempt) =>
    attempt === 1 ? new Response("rate limited", { status: 429 }) : ok("recovered")
  );
  try {
    const adapter = createDeepSeekAdapter({ apiKey: "k", retries: 3 });
    assert.equal(await adapter.call("s", "u", { maxTokens: 10 }), "recovered");
    assert.equal(m.calls.length, 2);
  } finally {
    m.restore();
  }
});

test("does not retry on 401 (fatal client error)", async () => {
  const m = mockFetch(() => new Response("unauthorized", { status: 401 }));
  try {
    const adapter = createDeepSeekAdapter({ apiKey: "k", retries: 3 });
    await assert.rejects(() => adapter.call("s", "u", { maxTokens: 10 }), /401/);
    assert.equal(m.calls.length, 1);
  } finally {
    m.restore();
  }
});
