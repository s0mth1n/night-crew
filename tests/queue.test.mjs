import test from "node:test";
import assert from "node:assert/strict";
import { pickKeys } from "../src/queue.mjs";

test("reads a plain JSON array", () => {
  assert.deepEqual(pickKeys('["S1","S3"]'), ["S1", "S3"]);
});

test("reads a JSON array wrapped in prose", () => {
  assert.deepEqual(pickKeys('Here are the safe ones:\n```json\n["S2"]\n```'), ["S2"]);
});

test("falls back to the issue keys it can see", () => {
  assert.deepEqual(pickKeys("I would fix S4 and S2 first."), ["S4", "S2"]);
});

test("drops keys it does not recognise", () => {
  assert.deepEqual(pickKeys('["S9","S1"]'), ["S1"]);
});
