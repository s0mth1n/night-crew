import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ensureState, log } from "./log.mjs";

const file = (name) => join(ensureState(), `checkpoint-${name}.json`);

// Each phase of the run keeps its own checkpoint, written to a temp file and
// renamed, so a kill mid-write leaves the previous one in place.
export function checkpointStore(name) {
  const path = file(name);
  return {
    name,
    save(event) {
      if (event.kind !== "workflow.checkpointed") return;
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint }));
      renameSync(tmp, path);
      log(`checkpoint ${name}: superstep ${event.checkpoint.superstep} done [${event.checkpoint.completedNodeIds.join(", ")}] next [${event.checkpoint.nextNodeIds.join(", ")}]`);
    },
    read() {
      if (!existsSync(path)) return null;
      return JSON.parse(readFileSync(path, "utf8"));
    },
    clear() {
      if (existsSync(path)) renameSync(path, `${path}.done-${Date.now()}`);
    },
  };
}
