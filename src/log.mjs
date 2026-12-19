import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const root = process.env.CREW_DATA ?? process.cwd();
export const runsDir = join(root, "runs");
export const stateDir = join(root, ".nightshift");
export const logFile = join(runsDir, "night-shift.log");

export function log(line) {
  mkdirSync(runsDir, { recursive: true });
  appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`);
}

export function ensureState() {
  mkdirSync(stateDir, { recursive: true });
  return stateDir;
}
