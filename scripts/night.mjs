// Runs the night crew once: pick the issues, fix them one by one, write the report.
// Re-running the same command resumes each phase from its last saved checkpoint.
import { log } from "../src/log.mjs";
import { cfg } from "../src/config.mjs";
import { paths, readJson, writeJson } from "../src/tools.mjs";
import { checkpointStore, createModel, createRunner, issueWorkflow, pickWorkflow, reportWorkflow } from "../src/crew.mjs";

const model = createModel();

async function phase(name, workflow, input) {
  const store = checkpointStore(name);
  const saved = store.read();
  const runner = createRunner(model, store);
  if (saved && (saved.checkpoint.nextNodeIds ?? []).length > 0) {
    log(`resume ${name} from superstep ${saved.checkpoint.superstep} (done: ${saved.checkpoint.completedNodeIds.join(", ")})`);
    return runner.resume(workflow, { input }, { checkpoint: saved.checkpoint });
  }
  if (saved) store.clear();
  return runner.run(workflow, { input });
}

log(`run start for ${cfg.repo}${process.env.MODEL === "echo" ? " (echo model)" : ""}`);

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
  try {
    const result = await phase(`issue-${issue.key}`, issueWorkflow(model), { key: issue.key });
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
  }
}

const results = readJson(paths.results(), {}) ?? {};
const summary = [
  `repo ${cfg.repo}`,
  `issues worked: ${queue.map((i) => i.key).join(", ") || "none"}`,
  ...queue.map((i) => {
    const r = results[i.key] ?? {};
    return `${i.key} ${i.rule} in ${i.file}: ${r.pr ? "pull request " + r.pr : "held (" + (r.reason ?? "unknown") + ")"}`;
  }),
].join("\n");
const reported = await phase("report", reportWorkflow(model), { summary });
const finalResults = readJson(paths.results(), {}) ?? {};
const held = Object.entries(finalResults).filter(([, r]) => !r.pr);
if (held.length) {
  process.exitCode = 1;
  log(`run end: ${reported.status}, ${held.length} issue(s) held without a pull request`);
} else {
  log(`run end: ${reported.status}, every issue that was worked has a pull request`);
}
console.log(JSON.stringify({ status: reported.status, output: reported.output }, null, 2));
