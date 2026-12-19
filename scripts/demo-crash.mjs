// Kills the crew in the middle of a fix, starts it again, and prints what was
// repeated and what was not. Runs on a throwaway copy of this project.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const dir = join("/tmp", `night-crew-demo-${Date.now()}`);
mkdirSync(dir, { recursive: true });
for (const entry of ["src", "scripts", "fixtures", "package.json", "LICENSE", "README.md"]) {
  cpSync(join(root, entry), join(dir, entry), { recursive: true });
}
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"));

const sh = (cmd, args, opts = {}) =>
  new Promise((resolve) => spawn(cmd, args, { cwd: dir, stdio: "ignore", ...opts }).once("exit", (code, signal) => resolve({ code, signal })));

await sh("git", ["init", "-q"]);
await sh("git", ["add", "-A"]);
await sh("git", ["-c", "user.email=demo@example.com", "-c", "user.name=demo", "commit", "-qm", "demo copy"]);

const env = {
  CREW_DATA: join(dir, ".crew"),
  TIRION_BIN: "stub",
  MODEL: "echo",
  CHECK_COMMAND: "true",
  CREW_FAKE_GATE: "OK",
  GITHUB_TOKEN: "",
};
const logFile = join(dir, ".crew", "runs", "night-shift.log");
const logText = () => (existsSync(logFile) ? readFileSync(logFile, "utf8") : "");
const count = (needle) => logText().split("\n").filter((l) => l.includes(needle)).length;

const child = spawn(process.execPath, ["scripts/night.mjs"], { cwd: dir, env: { ...process.env, ...env, CRASH_IN_FIX: "1" }, stdio: "ignore" });
const exited = new Promise((r) => child.once("exit", (code, signal) => r({ code, signal })));
const started = Date.now();
while (!logText().includes("fix S1: tirion on")) {
  if (child.exitCode !== null) throw new Error("the crew exited before the first fix");
  if (Date.now() - started > 60_000) throw new Error("the crew never reached the first fix");
  await new Promise((r) => setTimeout(r, 50));
}
child.kill("SIGKILL");
const crash = await exited;

const beforeResume = logText();
const resumed = spawnSync(process.execPath, ["scripts/night.mjs"], { cwd: dir, env: { ...process.env, ...env }, encoding: "utf8" });
const afterResume = logText();

const checkpoints = readdirSync(join(dir, ".crew", ".nightshift")).filter((f) => f.startsWith("checkpoint-") && f.endsWith(".json"));
const results = JSON.parse(readFileSync(join(dir, ".crew", ".nightshift", "results.json"), "utf8"));
const reportDir = join(dir, ".crew", "runs");
const report = readdirSync(reportDir).find((f) => f.startsWith("report-"));
const firstFixAttempts = beforeResume.split("\n").filter((l) => l.includes("fix S1: tirion on")).length;
const secondFixAttempts = afterResume.split("\n").filter((l) => l.includes("fix S1: tirion on")).length;

console.log(`crash: crew killed by ${crash.signal} during fix S1`);
console.log(`checkpoints on disk: ${checkpoints.join(", ")}`);
console.log(`fix S1 attempts: ${firstFixAttempts} before the kill, ${secondFixAttempts} after the restart`);
console.log(`resume lines:\n${afterResume.split("\n").filter((l) => l.includes("resume ") || l.includes("skip ")).join("\n")}`);
console.log(`results: ${JSON.stringify(results)}`);
console.log(`report: ${report ? readFileSync(join(reportDir, report), "utf8").trim().split("\n")[0] : "missing"}`);
console.log(`exit after restart: ${resumed.status}`);
process.exit(resumed.status ?? 1);
