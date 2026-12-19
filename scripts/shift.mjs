// The night shift: a worker that drains the crew's work until the window ends.
// The schedule file is the shift's memory, so a second host, a duplicate start
// or a restart after a crash still gives one run per interval, not two.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ensureState, log } from "../src/log.mjs";

const argHours = Number(process.argv[process.argv.indexOf("--hours") + 1] ?? 3);
const intervalMinutes = Number(process.env.SHIFT_INTERVAL_MINUTES ?? 20);
const scheduleFile = join(ensureState(), "schedule.json");

const readSchedule = () =>
  existsSync(scheduleFile) ? JSON.parse(readFileSync(scheduleFile, "utf8")) : { taskId: "night-crew", lastRunAt: null, windowEnd: null };
const writeSchedule = (value) => writeFileSync(scheduleFile, JSON.stringify(value, null, 2));

const schedule = readSchedule();
const now = () => Date.now();
const startedAt = new Date();
if (!schedule.windowEnd || new Date(schedule.windowEnd).getTime() < now()) {
  schedule.windowEnd = new Date(now() + argHours * 3600_000).toISOString();
}
writeSchedule(schedule);
log(`shift start: ${startedAt.toISOString()}, window ends ${schedule.windowEnd}, run every ${intervalMinutes} min`);

let runs = 0;
while (now() < new Date(schedule.windowEnd).getTime()) {
  const due = !schedule.lastRunAt || now() - new Date(schedule.lastRunAt).getTime() >= intervalMinutes * 60_000;
  if (due) {
    const ranAt = new Date().toISOString();
    log(`shift: due-run ${ranAt}`);
    const result = spawnSync(process.execPath, ["scripts/night.mjs"], { stdio: "inherit", env: process.env });
    schedule.lastRunAt = ranAt;
    writeSchedule(schedule);
    runs += 1;
    log(`shift: run ${runs} finished with exit ${result.status}`);
  }
  await new Promise((r) => setTimeout(r, 60_000));
}
log(`shift end: ${new Date().toISOString()}, ${runs} runs in this window`);
