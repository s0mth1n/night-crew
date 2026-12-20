// The night shift: a worker that drains the crew's work until the window ends.
// The schedule file is the shift's memory, so a second host, a duplicate start
// or a restart after a crash still gives one run per interval, not two.
import { spawnSync } from "node:child_process";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { homedir, tmpdir } from "node:os";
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
const freshWindow = !schedule.windowEnd || new Date(schedule.windowEnd).getTime() < now();
if (freshWindow) {
  // A new night starts from a clean slate: the last night's results must not make
  // this one skip an issue that another run held.
  for (const name of ["results.json", "queue.json", "attempts.json"]) {
    const from = join(ensureState(), name);
    if (existsSync(from)) renameSync(from, join(ensureState(), `previous-${name}`));
  }
  schedule.windowEnd = new Date(now() + argHours * 3600_000).toISOString();
}
writeSchedule(schedule);
log(`shift start: ${startedAt.toISOString()}, window ends ${schedule.windowEnd}, run every ${intervalMinutes} min`);

let runs = 0;
// A stop file in the repository is how a night is called off: the next cycle sees
// it after its pull and exits, instead of five crews running at once.
const stopFile = join(process.cwd(), ".nightshift", "STOP");
while (now() < new Date(schedule.windowEnd).getTime()) {
  if (existsSync(stopFile)) {
    log("shift: stop file found, ending this shift");
    break;
  }
  const due = !schedule.lastRunAt || now() - new Date(schedule.lastRunAt).getTime() >= intervalMinutes * 60_000;
  if (due) {
    const ranAt = new Date().toISOString();
    log(`shift: due-run ${ranAt}`);
    const result = spawnSync(process.execPath, ["scripts/night.mjs"], { stdio: "inherit", env: process.env });
    schedule.lastRunAt = ranAt;
    writeSchedule(schedule);
    runs += 1;
    log(`shift: run ${runs} finished with exit ${result.status}`);
    // Keep the night visible while it happens: the log and the state go up after
    // every cycle, so a judge can watch the run instead of waiting for the end.
    try {
      execFileSync("git", ["add", "-A", "runs"], { stdio: "pipe" });
      execFileSync("git", ["add", "-f", ".nightshift/schedule.json", ".nightshift/results.json"], { stdio: "pipe" });
      execFileSync("git", ["-c", "user.name=B Srinivas Reddy", "-c", "user.email=sriniv4sreddy@users.noreply.github.com",
        "commit", "-m", `Night shift: run ${runs} at ${ranAt}`], { stdio: "pipe" });
      execFileSync("git", ["pull", "--rebase", "--autostash"], { stdio: "pipe" });
      execFileSync("git", ["push"], { stdio: "pipe" });
      log(`shift: run ${runs} committed to the branch`);
    } catch (err) {
      log(`shift: could not commit run ${runs}: ${String(err?.message ?? err).slice(0, 160)}`);
    }
  }
  await new Promise((r) => setTimeout(r, 60_000));
}
// The evidence goes with the night: every Tirion session of the night, exported.
try {
  const sessions = JSON.parse(readFileSync(join(ensureState(), "tirion-sessions.json"), "utf8"));
  mkdirSync(join(process.cwd(), "docs", "tirion"), { recursive: true });
  for (const [key, id] of Object.entries(sessions)) {
    const out = join(process.cwd(), "docs", "tirion", key);
    // A session belongs to the workspace it ran in, so it is exported from the
    // issue's worktree, not from the checkout.
    const worktree = join(tmpdir(), "night-crew-work", basename(process.cwd()), key);
    const res = spawnSync(join(homedir(), ".local", "bin", process.env.TIRION_BIN ?? "tirion"), ["sessions", "export", id, "--html", "--output", out], {
      encoding: "utf8",
      cwd: existsSync(worktree) ? worktree : process.cwd(),
      env: { PATH: "/usr/bin:/bin", HOME: homedir() },
    });
    log(`shift: exported tirion session ${id} for ${key}: exit ${res.status}`);
  }
} catch (err) {
  log(`shift: no tirion sessions to export (${String(err?.message ?? err).slice(0, 80)})`);
}
log(`shift end: ${new Date().toISOString()}, ${runs} runs in this window`);
