import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const root = process.env.CREW_DATA ?? process.cwd();
export const runsDir = join(root, "runs");
export const stateDir = join(root, ".nightshift");
// One log per run, named after the Actions run and job, so every timestamp is
// bound to a real run rather than to whatever wrote last.
const runId = process.env.GITHUB_RUN_ID;
const jobId = process.env.GITHUB_JOB;
export const logFile = join(runsDir, runId ? `night-shift-${runId}-${jobId ?? "local"}.log` : "night-shift.log");

export function log(line) {
  mkdirSync(runsDir, { recursive: true });
  const prefix = runId ? `[run ${runId}/${jobId ?? "?"}] ` : "";
  appendFileSync(logFile, `${new Date().toISOString()} ${prefix}${line}\n`);
}

export function ensureState() {
  mkdirSync(stateDir, { recursive: true });
  return stateDir;
}
