import test from "node:test";
import assert from "node:assert/strict";
import { pickKeys } from "../src/queue.mjs";

const KNOWN = ["S1", "S2", "S3", "S4"];

test("reads a plain JSON array", () => {
  assert.deepEqual(pickKeys('["S1","S3"]', KNOWN), ["S1", "S3"]);
});

test("reads a JSON array wrapped in prose", () => {
  assert.deepEqual(pickKeys('Here are the safe ones:\n```json\n["S2"]\n```', KNOWN), ["S2"]);
});

test("falls back to the issue keys it can see", () => {
  assert.deepEqual(pickKeys("I would fix S4 and S2 first.", KNOWN), ["S4", "S2"]);
});

test("drops keys it does not recognise", () => {
  assert.deepEqual(pickKeys('["S9","S1"]', KNOWN), ["S1"]);
});

test("an empty answer queues nothing", () => {
  assert.deepEqual(pickKeys("[]", KNOWN), []);
});

test("an unparseable answer queues nothing", () => {
  assert.deepEqual(pickKeys("Nothing here is safe to touch tonight.", KNOWN), []);
});

test("a hallucinated key queues nothing", () => {
  assert.deepEqual(pickKeys('["S99","nope"]', KNOWN), []);
});
