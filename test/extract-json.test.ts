// Regression tests for extractJson() — the shared JSON recovery helper.
// Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { extractJson } from "../src/adapters/llm/adapter.js";

test("returns clean JSON untouched", () => {
  const raw = '{"a":1}';
  assert.equal(extractJson(raw), raw);
});

test("strips ```json fences", () => {
  const raw = '```json\n[{"id":"idea_01"}]\n```';
  assert.deepEqual(JSON.parse(extractJson(raw)), [{ id: "idea_01" }]);
});

test("strips bare ``` fences", () => {
  const raw = '```\n{"a":1}\n```';
  assert.deepEqual(JSON.parse(extractJson(raw)), { a: 1 });
});

test("ignores prose before the payload", () => {
  const raw = 'Here are the ideas:\n[{"id":"idea_01"}]\nHope this helps!';
  assert.deepEqual(JSON.parse(extractJson(raw)), [{ id: "idea_01" }]);
});

test("skips a stray bracket in prose before the real array", () => {
  // The old implementation anchored on the first "[" and returned "[1]" or
  // similar garbage. We must find the actual JSON payload.
  const raw = 'Note [see above]:\n[{"id":"idea_01","idea_text":"x"}]';
  assert.deepEqual(JSON.parse(extractJson(raw)), [{ id: "idea_01", idea_text: "x" }]);
});

test("handles brackets inside JSON strings", () => {
  const raw = '[{"idea_text":"a [bracket] and {brace} inside"}]';
  assert.deepEqual(JSON.parse(extractJson(raw)), [
    { idea_text: "a [bracket] and {brace} inside" },
  ]);
});

test("handles escaped quotes inside strings", () => {
  const raw = '[{"idea_text":"she said \\"hi\\" [ok]"}]';
  assert.deepEqual(JSON.parse(extractJson(raw)), [{ idea_text: 'she said "hi" [ok]' }]);
});

test("recovers a single object from a truncated array (Phase 2 failure shape)", () => {
  // Reproduces the reported crash: the model emitted one complete idea object
  // but the surrounding array was cut off / malformed.
  const raw = `[
  {
    "id": "idea_09",
    "idea_text": "'The Provocation Inverted': a one-minute trailer",
    "source_tag": "analogy",
    "belief_challenge": "Challenges the framing's register",
    "raw_notes": "Cheap to make."
  }
]`;
  const parsed = JSON.parse(extractJson(raw));
  assert.ok(Array.isArray(parsed));
  assert.equal(parsed[0].id, "idea_09");
});

test("returns raw text when nothing parses (caller throws with full body)", () => {
  const raw = "no json here at all";
  assert.equal(extractJson(raw), raw);
});
