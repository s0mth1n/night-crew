// Runs the night crew once: pick the issues, fix them one by one, write the report.
// Re-running the same command resumes each phase from its last saved checkpoint.
import { rmSync } from "node:fs";
import { log } from "../src/log.mjs";
import { cfg } from "../src/config.mjs";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { paths, readJson, writeJson } from "../src/tools.mjs";
import { ensureState } from "../src/log.mjs";
import { checkpointStore, createModel, createRunner, issueWorkflow, pickWorkflow, reportWorkflow } from "../src/crew.mjs";

const model = createModel();

async function phase(name, workflow, input, journalId = null) {
  const store = checkpointStore(name);
  const saved = store.read();
  const runner = createRunner(model, store, journalId ?? name);
  if (saved && (saved.checkpoint.nextNodeIds ?? []).length > 0) {
    log(`resume ${name} from superstep ${saved.checkpoint.superstep} (done: ${saved.checkpoint.completedNodeIds.join(", ")})`);
    return runner.resume(workflow, { input }, { checkpoint: saved.checkpoint });
  }
  if (saved) store.clear();
  return runner.run(workflow, { input });
}

// One crew per checkout: two processes would share checkpoints and worktrees.
const lockFile = join(ensureState(), "lock");
function takeLock() {
  try {
    writeFileSync(lockFile, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), run: process.env.GITHUB_RUN_ID ?? null }), { flag: "wx" });
    return true;
  } catch {
    const held = readJson(lockFile, {});
    const age = Date.now() - new Date(held.at ?? 0).getTime();
    let alive = false;
    try { process.kill(held.pid, 0); alive = true; } catch { alive = false; }
    if (!alive || age > 6 * 3600_000) {
      writeFileSync(lockFile, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), run: process.env.GITHUB_RUN_ID ?? null }));
      log(`lock: took over from pid ${held.pid} (alive ${alive}, age ${Math.round(age / 60000)} min)`);
      return true;
    }
    return false;
  }
}
if (!takeLock()) {
  log("lock: another crew holds this checkout, leaving this run to it");
  process.exit(0);
}

log(`run start for ${cfg.repo}${process.env.MODEL === "echo" ? " (echo model)" : ""}`);

// When the night's queue is used up, the next wake picks the next batch, so a
// shift keeps working instead of stopping after one batch.
const currentQueue = readJson(paths.queue(), null);
const currentResults = readJson(paths.results(), {}) ?? {};
if (currentQueue && currentQueue.every((i) => {
  const r = currentResults[i.key];
  return r && (r.pr || r.reason);
})) {
  log(`queue drained: ${currentQueue.length} issue(s) handled, the next wake picks more`);
  rmSync(paths.queue(), { force: true });
}

if (!readJson(paths.queue(), null)) {
  const picked = await phase("pick", pickWorkflow(model), { repo: cfg.repo });
  log(`picked: ${JSON.stringify(picked.output)}`);
}

const queue = readJson(paths.queue(), []) ?? [];
for (const issue of queue) {
  const done = (readJson(paths.results(), {}) ?? {})[issue.key];
  if (done && (done.pr || done.reason)) {
    log(`skip ${issue.key}: already handled (${done.pr ?? done.reason})`);
    continue;
  }
  const attempts = readJson(paths.attempts(), {}) ?? {};
  const attempt = (attempts[issue.key] ?? 0) + 1;
  attempts[issue.key] = attempt;
  writeJson(paths.attempts(), attempts);
  if (attempt > 1) log(`issue ${issue.key}: attempt ${attempt}, the previous attempt did not finish`);
  try {
    // A fresh journal per attempt: the fix step is restartable and resets its
    // worktree, while push and open_pr stay safe because they are idempotent by
    // branch and by an existing pull request.
    const result = await phase(`issue-${issue.key}`, issueWorkflow(model), { key: issue.key, attempt }, `issue-${issue.key}-a${attempt}`);
    if (result.status !== "succeeded") {
      const failed = readJson(paths.results(), {}) ?? {};
      failed[issue.key] = { ...(failed[issue.key] ?? {}), pr: null, reason: `workflow ${result.status}` };
      writeJson(paths.results(), failed);
    }
    log(`issue ${issue.key}: ${result.status}`);
  } catch (err) {
    const failed = readJson(paths.results(), {}) ?? {};
    failed[issue.key] = { ...(failed[issue.key] ?? {}), pr: null, reason: `failed: ${String(err?.message ?? err).slice(0, 120)}` };
    writeJson(paths.results(), failed);
    log(`issue ${issue.key}: failed, ${String(err?.message ?? err).slice(0, 160)}`);
    log(`issue ${issue.key}: a step with an external side effect was refused on resume rather than replayed; it stays held and the report says so`);
  }
}

const results = readJson(paths.results(), {}) ?? {};
// The report leads with what was refused and why. That is the part a person
// actually needs in the morning, and the part that shows the crew has judgement.
const issueUrl = (key) => `https://sonarcloud.io/project/issues?id=${cfg.sonarProject}&issues=${key}`;
const refused = queue.filter((i) => !(results[i.key] ?? {}).pr);
const fixed = queue.filter((i) => (results[i.key] ?? {}).pr);
const summary = [
  `repo ${cfg.repo}`,
  `refused ${refused.length}, fixed ${fixed.length}, of ${queue.length} issues worked`,
  ...refused.map((i) => {
    const r = results[i.key] ?? {};
    return `REFUSED ${i.rule} in ${i.file}: ${r.reason ?? "not attempted"} (check: ${issueUrl(i.key)})`;
  }),
  ...fixed.map((i) => {
    const r = results[i.key] ?? {};
    return `FIXED ${i.rule} in ${i.file}: pull request ${r.pr}, gate ${r.gate ?? "unknown"} on ${String(r.sha ?? "").slice(0, 8)} (check: ${issueUrl(i.key)})`;
  }),
].join("\n");
const reported = await phase("report", reportWorkflow(model), { summary });
const finalResults = readJson(paths.results(), {}) ?? {};
try { rmSync(lockFile, { force: true }); } catch { /* nothing to release */ }
const held = Object.entries(finalResults).filter(([, r]) => !r.pr);
if (held.length) {
  process.exitCode = 1;
  log(`run end: ${reported.status}, ${held.length} issue(s) held without a pull request`);
} else {
  log(`run end: ${reported.status}, every issue that was worked has a pull request`);
}
console.log(JSON.stringify({ status: reported.status, output: reported.output }, null, 2));
