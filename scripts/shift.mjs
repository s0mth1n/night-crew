// The night shift: a worker that drains the crew's work until the window ends.
// The schedule file is the shift's memory, so a second host, a duplicate start
// or a restart after a crash still gives one run per interval, not two.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { homedir, tmpdir } from "node:os";
import { ensureState, log } from "../src/log.mjs";

// Children get a fixed PATH and HOME, never the whole environment.
const CHILD_ENV = { PATH: "/usr/bin:/bin", HOME: homedir() };
const GIT_ENV = { ...CHILD_ENV, GIT_AUTHOR_NAME: "B Srinivas Reddy", GIT_AUTHOR_EMAIL: "sriniv4sreddy@users.noreply.github.com", GIT_COMMITTER_NAME: "B Srinivas Reddy", GIT_COMMITTER_EMAIL: "sriniv4sreddy@users.noreply.github.com" };

// Every git call in the commit-back is bounded and non-interactive: a push that
// waits for a credential, or a rebase that stops on a conflict, used to leave the
// shift silent for hours, which read as a quiet night.
const GIT_ENV_SAFE = { ...GIT_ENV, GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "/bin/true", GCM_INTERACTIVE: "never" };
const gitStep = (label, args) => {
  log(`shift: git ${label} start`);
  process.stdout.write(`shift: git ${label} start\n`);
  try {
    execFileSync("/usr/bin/git", args, {
      stdio: "pipe",
      env: GIT_ENV_SAFE,
      encoding: "utf8",
      timeout: 120_000,
      killSignal: "SIGKILL",
    });
    log(`shift: git ${label} ok`);
    process.stdout.write(`shift: git ${label} ok\n`);
    return { ok: true };
  } catch (err) {
    const detail = String(err?.stderr ?? err?.message ?? err).replace(/\s+/g, " ").trim().slice(0, 300);
    log(`shift: git ${label} failed: ${detail || "no output"}`);
    process.stdout.write(`shift: git ${label} failed: ${detail || "no output"}\n`);
    return { ok: false, detail };
  }
};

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
    const result = spawnSync(process.execPath, ["scripts/night.mjs"], { stdio: "inherit", env: { ...CHILD_ENV, CREW_DATA: process.env.CREW_DATA ?? "", MODEL: process.env.MODEL ?? "", SONAR_PROJECT_KEY: process.env.SONAR_PROJECT_KEY ?? "", GITHUB_REPOSITORY: process.env.GITHUB_REPOSITORY ?? "", GITHUB_TOKEN: process.env.GITHUB_TOKEN ?? "", CREW_PUSH_TOKEN: process.env.CREW_PUSH_TOKEN ?? "", GITHUB_RUN_ID: process.env.GITHUB_RUN_ID ?? "", GITHUB_JOB: process.env.GITHUB_JOB ?? "", TIRION_BIN: process.env.TIRION_BIN ?? "tirion" } });
    schedule.lastRunAt = ranAt;
    writeSchedule(schedule);
    runs += 1;
    log(`shift: run ${runs} finished with exit ${result.status}`);
    // Keep the night visible while it happens: the log and the state go up after
    // every cycle, so a judge can watch the run instead of waiting for the end.
    try {
      gitStep("add runs", ["add", "-A", "runs"]);
      gitStep("add state", ["add", "-f", ".nightshift/schedule.json", ".nightshift/results.json"]);
      gitStep("commit", ["commit", "-m", `Night shift: run ${runs} at ${ranAt}`]);
      // The night's log and state go to their own branch, so a night never
      // depends on nobody touching main while it runs. A second job, or a stray
      // one, can move that branch first: rebase onto it once and retry.
      const pushed = gitStep("push state", ["push", "origin", "HEAD:refs/heads/night-crew/state"]);
      if (!pushed.ok) {
        const fetched = gitStep("fetch state", ["fetch", "origin", "night-crew/state"]);
        // The checkout is not clean: npm install can rewrite package-lock.json, and
        // the crew leaves files behind, so a plain rebase refuses to start with
        // "cannot rebase: You have unstaged changes" and the night's log never
        // reaches the branch. Autostash carries those changes across the rebase.
        if (fetched.ok && gitStep("rebase state", ["rebase", "--autostash", "FETCH_HEAD"]).ok) {
          gitStep("push state retry", ["push", "origin", "HEAD:refs/heads/night-crew/state"]);
        } else {
          gitStep("rebase abort", ["rebase", "--abort"]);
          // A log branch only needs the newest night's log: if the histories cannot
          // be reconciled, the branch tip is replaced with this one rather than the
          // night going unrecorded.
          gitStep("push state force", ["push", "--force-with-lease", "origin", "HEAD:refs/heads/night-crew/state"]);
        }
      }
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
