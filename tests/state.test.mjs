import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.CREW_DATA = mkdtempSync(join(tmpdir(), "crew-test-"));
const { checkpointStore } = await import("../src/state.mjs");

const event = (superstep, done, next) => ({
  kind: "workflow.checkpointed",
  workflowRunId: "run-1",
  checkpoint: { superstep, completedNodeIds: done, nextNodeIds: next },
});

test("a checkpoint is written and read back", () => {
  const store = checkpointStore("pick");
  store.save(event(2, ["input", "collect"], ["triage"]));
  const saved = store.read();
  assert.equal(saved.checkpoint.superstep, 2);
  assert.deepEqual(saved.checkpoint.nextNodeIds, ["triage"]);
});

test("events other than a checkpoint are ignored", () => {
  const store = checkpointStore("other");
  store.save({ kind: "workflow.started" });
  assert.equal(store.read(), null);
});

test("each phase keeps its own file", () => {
  checkpointStore("pick").save(event(1, ["input"], ["collect"]));
  checkpointStore("issue-S1").save(event(0, ["input"], ["fix"]));
  const files = readdirSync(process.env.CREW_DATA + "/.nightshift").filter((f) => f.startsWith("checkpoint-"));
  assert.equal(files.length, 2);
});
