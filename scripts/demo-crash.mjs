// Kills the crew in the middle of a fix, starts it again, and prints what was
// repeated and what was not. Runs on a throwaway copy of this project.
import { spawn, spawnSync } from "node:child_process";
import { homedir } from "node:os";
import http from "node:http";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const dir = join("/tmp", `night-crew-demo-${Date.now()}`);
mkdirSync(dir, { recursive: true });
for (const entry of ["src", "scripts", "fixtures", "package.json", "LICENSE", "README.md"]) {
  cpSync(join(root, entry), join(dir, entry), { recursive: true });
}
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"));

// Fixed PATH and HOME for every child, never the parent's environment.
const CHILD_ENV = { PATH: "/usr/bin:/bin", HOME: homedir() };

const sh = (cmd, args, opts = {}) =>
  new Promise((resolve) => spawn(cmd, args, { cwd: dir, stdio: "ignore", env: CHILD_ENV, ...opts }).once("exit", (code, signal) => resolve({ code, signal })));

await sh("git", ["init", "-q"]);
await sh("git", ["add", "-A"]);
await sh("git", ["-c", "user.email=demo@example.com", "-c", "user.name=demo", "commit", "-qm", "demo copy"]);

// A stub SonarQube on a local port: the demo reads a real gate endpoint, it does
// not switch the gate off inside the crew.
const gate = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ projectStatus: { status: "OK", conditions: [] } }));
});
await new Promise((r) => gate.listen(8799, "127.0.0.1", r));

const env = {
  CREW_DATA: join(dir, ".crew"),
  TIRION_BIN: "stub",
  MODEL: "echo",
  CHECK_COMMAND: "true",
  SONAR_HOST_URL: "http://127.0.0.1:8799",
  SONAR_PROJECT_KEY: "demo",
  GITHUB_TOKEN: "",
};
// The demo runs on the echo model, which cannot pick issues, so tonight's queue
// is seeded with one issue. Everything after that is the crew's own work.
mkdirSync(join(dir, ".crew", ".nightshift"), { recursive: true });
writeFileSync(
  join(dir, ".crew", ".nightshift", "queue.json"),
  JSON.stringify([{ key: "S1", rule: "typescript:S1854", file: "src/log.mjs", line: 5, severity: "MINOR", message: "Remove this useless assignment." }]),
);

const logFile = join(dir, ".crew", "runs", "night-shift.log");
const logText = () => (existsSync(logFile) ? readFileSync(logFile, "utf8") : "");
const count = (needle) => logText().split("\n").filter((l) => l.includes(needle)).length;

const child = spawn(process.execPath, ["scripts/night.mjs"], { cwd: dir, env: { ...CHILD_ENV, ...env, CRASH_IN_FIX: "1" }, stdio: "ignore" });
const exited = new Promise((r) => child.once("exit", (code, signal) => r({ code, signal })));
const started = Date.now();
while (!logText().includes("fix S1: attempt 1 started")) {
  if (child.exitCode !== null) throw new Error("the crew exited before the first fix");
  if (Date.now() - started > 60_000) throw new Error("the crew never reached the first fix");
  await new Promise((r) => setTimeout(r, 50));
}
child.kill("SIGKILL");
const crash = await exited;

const beforeResume = logText();
const resumed = spawnSync(process.execPath, ["scripts/night.mjs"], { cwd: dir, env: { ...CHILD_ENV, ...env }, encoding: "utf8" });
const afterResume = logText();

const checkpoints = readdirSync(join(dir, ".crew", ".nightshift")).filter((f) => f.startsWith("checkpoint-") && f.endsWith(".json"));
const results = JSON.parse(readFileSync(join(dir, ".crew", ".nightshift", "results.json"), "utf8"));
const reportDir = join(dir, ".crew", "runs");
const report = readdirSync(reportDir).find((f) => f.startsWith("report-"));
// Assert on what is in the repository, not on a log line: one commit on the
// issue branch, and the change written exactly once.
const commits = spawnSync("git", ["log", "--oneline", "night/s1", "^master"], { cwd: dir, encoding: "utf8", env: CHILD_ENV }).stdout.trim().split("\n").filter(Boolean);
const changed = spawnSync("git", ["show", "night/s1:src/log.mjs"], { cwd: dir, encoding: "utf8", env: CHILD_ENV }).stdout ?? "";
const markers = changed.split("// fix typescript:S1854").length - 1;
const firstFixAttempts = beforeResume.split("\n").filter((l) => l.includes("attempt") && l.includes("started")).length;
const secondFixAttempts = afterResume.split("\n").filter((l) => l.includes("attempt") && l.includes("started")).length;

console.log(`crash: crew killed by ${crash.signal} during fix S1`);
console.log(`checkpoints on disk: ${checkpoints.join(", ")}`);
console.log(`fix S1 attempts: ${firstFixAttempts} before the kill, ${secondFixAttempts} after the restart`);
console.log(`resume lines:\n${afterResume.split("\n").filter((l) => l.includes("resume ") || l.includes("skip ")).join("\n")}`);
console.log(`results: ${JSON.stringify(results)}`);
console.log(`report: ${report ? readFileSync(join(reportDir, report), "utf8").trim().split("\n")[0] : "missing"}`);
console.log(`night/s1 commits: ${commits.length}, change written ${markers} time(s)`);
const completed = commits.length === 1 && markers === 1;
console.log(completed ? "resumed and completed: one commit, one change" : "resume did not complete cleanly");
gate.close();
process.exit(completed ? 0 : 1);
