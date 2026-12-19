import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tool } from "@future-agi/omega-core";
import { cfg, fixtureMode } from "./config.mjs";
import { ensureState, log, runsDir } from "./log.mjs";
import { fetchIssues, gateStatus } from "./sonar.mjs";
import { git, openPullRequest, pushBranch } from "./github.mjs";
import { pickKeys } from "./queue.mjs";

export const paths = {
  issues: () => join(ensureState(), "issues.json"),
  queue: () => join(ensureState(), "queue.json"),
  results: () => join(ensureState(), "results.json"),
  work: (key) => join(ensureState(), "work", key),
};

export const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : fallback);
export function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2));
}

const issuePrompt = (issue) => [
  `Fix one SonarQube issue in this repository.`,
  ``,
  `Rule: ${issue.rule} (${issue.severity ?? "MAJOR"})`,
  `File: ${issue.file}${issue.line ? `:${issue.line}` : ""}`,
  `Issue: ${issue.message}`,
  ``,
  `Make the smallest change that fixes it. Do not touch other files, do not reformat, do not change tests.`,
  `When you are done, stop.`,
].join("\n");

function runTirion(issue, cwd) {
  const promptLog = join(runsDir, `tirion-${issue.key}.log`);
  mkdirSync(runsDir, { recursive: true });
  if (cfg.tirionBin === "stub") {
    // Offline path used by scripts/demo-crash.mjs. Never used in a real run.
    appendFileSync(promptLog, `${new Date().toISOString()} stub tirion for ${issue.key}\n`);
    if (process.env.CRASH_IN_FIX === "1") {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300_000);
    }
    return { ok: true, stub: true };
  }
  const res = spawnSync(
    cfg.tirionBin,
    [
      "--prompt", issuePrompt(issue),
      "--mode", "build",
      "--access", "workspace",
      "--build-provider-profile", cfg.tirionProvider,
      "--build-base-model", cfg.tirionModel,
    ],
    { cwd, encoding: "utf8", timeout: 20 * 60 * 1000 },
  );
  appendFileSync(promptLog, `${new Date().toISOString()} exit ${res.status}\n${res.stdout ?? ""}\n${res.stderr ?? ""}\n`);
  return { ok: res.status === 0, status: res.status };
}

export function createTools() {
  const collect = tool({
    name: "collect_issues",
    description: "Read the open SonarQube issues for the project.",
    inputSchema: { repo: "string" },
    execute: async () => {
      const live = await fetchIssues();
      const issues = live ?? readJson(join(process.cwd(), "fixtures", "issues.json"), []);
      writeJson(paths.issues(), issues);
      log(`collect: ${issues.length} open issues (${live ? "sonarqube" : "fixture"})`);
      return { issues };
    },
  });

  const queue = tool({
    name: "save_queue",
    description: "Save the issues this run will work on, in order.",
    inputSchema: { keys: "string" },
    execute: ({ keys }) => {
      const all = readJson(paths.issues(), []);
      const wanted = pickKeys(keys, all.map((i) => i.key));
      const picked = wanted.length ? all.filter((i) => wanted.includes(i.key)) : all;
      const chosen = picked.slice(0, cfg.maxIssues);
      writeJson(paths.queue(), chosen);
      log(`queue: ${chosen.map((i) => i.key).join(", ") || "empty"}`);
      return { count: chosen.length, keys: chosen.map((i) => i.key) };
    },
  });

  const fix = tool({
    name: "fix_issue",
    description: "Give one issue to Tirion in its own git worktree and commit what it changed.",
    inputSchema: { key: "string" },
    execute: (args) => {
      const issue = (readJson(paths.queue(), []) ?? []).find((i) => i.key === args.key) ?? args;
      const worktree = paths.work(issue.key);
      const branch = `night/${issue.key.toLowerCase()}`;
      mkdirSync(dirname(worktree), { recursive: true });
      if (!existsSync(worktree)) {
        git(["worktree", "add", "-B", branch, worktree, "HEAD"], process.cwd());
      }
      log(`fix ${issue.key}: tirion on ${issue.rule} in ${issue.file}`);
      const res = runTirion(issue, worktree);
      if (!res.ok) {
        log(`fix ${issue.key}: tirion failed with ${res.status}`);
        throw new Error(`tirion failed for ${issue.key} (exit ${res.status})`);
      }
      if (res.stub) {
        appendFileSync(join(worktree, issue.file), `\n// fix ${issue.rule}\n`);
      }
      const dirty = git(["status", "--porcelain"], worktree);
      if (dirty) {
        git(["add", "-A"], worktree);
        git(["-c", "user.name=" + (process.env.GIT_AUTHOR_NAME ?? "B Srinivas Reddy"),
             "-c", "user.email=" + (process.env.GIT_AUTHOR_EMAIL ?? "sriniv4sreddy@users.noreply.github.com"),
             "commit", "-m", `Fix ${issue.rule} in ${issue.file}`], worktree);
      }
      log(`fix ${issue.key}: ${dirty ? "committed on " + branch : "nothing to commit"}`);
      return { key: issue.key, branch, worktree, changed: Boolean(dirty) };
    },
  });

  const push = tool({
    name: "push_branch",
    description: "Push the branch so SonarQube can analyse it before the gate is read.",
    inputSchema: { key: "string", branch: "string" },
    execute: ({ key, branch }) => {
      const pushed = pushBranch(branch, paths.work(key));
      log(`push ${key}: ${pushed ? "branch " + branch + " is on the remote" : "no token, kept local"}`);
      return { key, branch, pushed };
    },
  });

  const verify = tool({
    name: "verify_issue",
    description: "Run the checks and read the quality gate for the branch.",
    inputSchema: { key: "string", branch: "string" },
    execute: async ({ key, branch }) => {
      const worktree = paths.work(key);
      const checks = spawnSync("sh", ["-c", cfg.checkCommand], { cwd: worktree, encoding: "utf8", timeout: 20 * 60 * 1000 });
      const checksOk = checks.status === 0;
      // Automatic analysis picks the branch up within a minute or two; wait for
      // its result rather than calling an unanalysed branch a failure.
      let gate = await gateStatus({ branch });
      for (let i = 0; i < 18 && gate.status === "UNKNOWN"; i++) {
        await new Promise((r) => setTimeout(r, 10_000));
        gate = await gateStatus({ branch });
      }
      log(`verify ${key}: checks ${checksOk ? "green" : "red"}, gate ${gate.status}`);
      return { key, branch, checksOk, gate: gate.status, conditions: gate.conditions };
    },
  });

  const pr = tool({
    name: "open_pr",
    description: "Push the branch and open a pull request, only when the gate passed.",
    inputSchema: { key: "string", branch: "string", gate: "string" },
    execute: async ({ key, branch, gate }) => {
      const results = readJson(paths.results(), {});
      if (gate !== "OK" && gate !== "PASSED") {
        results[key] = { ...(results[key] ?? {}), branch, pr: null, reason: `gate ${gate}` };
        writeJson(paths.results(), results);
        log(`pr ${key}: held, gate is ${gate}`);
        return { key, opened: false, reason: `gate ${gate}` };
      }
      const worktree = paths.work(key);
      const pushed = pushBranch(branch, worktree);
      const issue = (readJson(paths.queue(), []) ?? []).find((i) => i.key === key) ?? {};
      const opened = await openPullRequest({
        branch,
        title: `Fix ${issue.rule ?? "issue"} in ${issue.file ?? "the code"}`,
        body: [
          `SonarQube issue: ${issue.rule ?? key} in ${issue.file ?? ""}`,
          ``,
          issue.message ?? "",
          ``,
          process.env.CREW_FAKE_GATE
            ? "Dry run: no Sonar project configured, so no gate was read."
            : `Fixed by Tirion. Quality gate on this branch: ${gate}.`,
        ].join("\n"),
      });
      results[key] = { ...(results[key] ?? {}), branch, pushed, pr: opened.url, reason: opened.reason ?? null };
      writeJson(paths.results(), results);
      log(`pr ${key}: ${opened.url ?? "no token, branch kept local"}`);
      return { key, opened: Boolean(opened.url), url: opened.url };
    },
  });

  const report = tool({
    name: "write_report",
    description: "Write the morning report from what the run did.",
    inputSchema: { text: "string" },
    execute: ({ text }) => {
      const file = join(runsDir, `report-${new Date().toISOString().slice(0, 10)}.md`);
      mkdirSync(runsDir, { recursive: true });
      writeFileSync(file, `${text}\n`);
      log(`report: ${file}`);
      return { file };
    },
  });

  return [collect, queue, fix, push, verify, pr, report];
}
