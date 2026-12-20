import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { homedir, tmpdir } from "node:os";
import { tool } from "@future-agi/omega-core";
import { cfg, fixtureMode } from "./config.mjs";
import { ensureState, log, runsDir } from "./log.mjs";
import { analysisRevision, fetchIssues, gateStatus } from "./sonar.mjs";
import { closePullRequest, countOpenPullRequests, findOpenPullRequest, git, markReady, openPullRequest, pushBranch } from "./github.mjs";
import { pickKeys } from "./queue.mjs";
import { allowed, reason as ruleReason } from "./rules.mjs";

export const paths = {
  issues: () => join(ensureState(), "issues.json"),
  queue: () => join(ensureState(), "queue.json"),
  results: () => join(ensureState(), "results.json"),
  // Unique per checkout: two repositories must never share a worktree path.
  work: (key) => join(tmpdir(), "night-crew-work", basename(process.cwd()), key),
  attempts: () => join(ensureState(), "attempts.json"),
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

// A Tirion session belongs to a workspace, and each issue has its own worktree, so
// the night keeps one session per issue and exports them together at the end.
export function tirionSession(issueKey) {
  const file = join(ensureState(), "tirion-sessions.json");
  const saved = readJson(file, {});
  const id = saved[issueKey] ?? `night-crew-${new Date().toISOString().slice(0, 10)}-${issueKey}`;
  if (!saved[issueKey]) {
    saved[issueKey] = id;
    writeJson(file, saved);
  }
  return id;
}

// A child gets a fixed PATH and the few variables it needs, never the whole
// environment: PATH built from the parent's is a security finding (S4036).
const FIXED_PATH = "/usr/bin:/bin";
const tirionBin = () => (cfg.tirionBin.includes("/") ? cfg.tirionBin : join(homedir(), ".local", "bin", cfg.tirionBin));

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
  // Headless controls, spelled out: no automatic routing, no waiting for a person,
  // one session for the whole night, a cost cap, and a result file instead of a
  // guess from the exit code.
  const sessionId = tirionSession(issue.key);
  const resultFile = join(runsDir, `tirion-${issue.key}.json`);
  const res = spawnSync(
    tirionBin(),
    [
      "--prompt", issuePrompt(issue),
      "--mode", "build",
      "--access", "workspace",
      "--prompt-permission-mode", "fail-on-ask",
      "--build-provider-profile", cfg.tirionProvider,
      "--build-base-model", cfg.tirionModel,
      "--max-output-tokens", "8192",
      "--session-id", sessionId,
      "--resume-existing",
      "--result-file", resultFile,
    ],
    {
      cwd,
      encoding: "utf8",
      timeout: 8 * 60 * 1000,
      killSignal: "SIGKILL",
      env: {
        PATH: FIXED_PATH,
        HOME: homedir(),
        TIRION_SESSION_COST_CAP_USD: process.env.TIRION_SESSION_COST_CAP_USD ?? "2",
      },
    },
  );
  const outcome = readJson(resultFile, null);
  if (outcome) {
    log(`fix ${issue.key}: tirion ${outcome.outcome?.status ?? "?"}/${outcome.exit_classification ?? "?"}${outcome.incomplete?.had_tool_successes ? " (had tool successes)" : ""}`);
  }
  appendFileSync(promptLog, `${new Date().toISOString()} exit ${res.status}\n${res.stdout ?? ""}\n${res.stderr ?? ""}\n`);
  return { ok: res.status === 0, status: res.status, classification: outcome?.exit_classification ?? null };
}

export function createTools() {
  const collect = tool({
    name: "collect_issues",
    readOnly: true,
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
    execute: async ({ keys }) => {
      const all = readJson(paths.issues(), []);
      const results = readJson(paths.results(), {}) ?? {};
      // Anything the crew will not touch is refused here, by rule name, with a reason.
      const refusals = all.filter((i) => !allowed(i.rule));
      for (const issue of refusals) {
        results[issue.key] = { ...(results[issue.key] ?? {}), pr: null, reason: ruleReason(issue.rule) };
      }
      writeJson(paths.results(), results);
      const eligible = all.filter((i) => allowed(i.rule));
      // The allowlist is the gate, not the model: the model only orders what is
      // already eligible. If it names nothing usable, the eligible issues are
      // still worked, in severity order, because each one is a rule we chose.
      const wanted = pickKeys(keys, eligible.map((i) => i.key));
      const order = ["BLOCKER", "CRITICAL", "MAJOR", "MINOR", "INFO"];
      const ranked = [...eligible].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
      const picked = wanted.length
        ? [...wanted.map((k) => eligible.find((i) => i.key === k)), ...ranked.filter((i) => !wanted.includes(i.key))]
        : ranked;
      // Automatic analysis only covers the five most recently active pull requests,
      // so the crew keeps at most four open at a time and every one of them is analysed.
      const open = await countOpenPullRequests();
      const room = Math.max(0, 4 - open);
      const chosen = room === 0 ? [] : picked.slice(0, Math.min(cfg.maxIssues, room));
      if (room === 0) log(`queue: ${open} pull requests already open, nothing new tonight`);
      writeJson(paths.queue(), chosen);
      log(`queue: ${chosen.map((i) => `${i.key} ${i.rule}`).join(", ") || "empty"}, refused ${refusals.length} issue(s) by rule`);
      return { count: chosen.length, keys: chosen.map((i) => i.key) };
    },
  });

  // Restartable by design: the worktree is put back to the branch's committed
  // state and the call carries the attempt number, so the tool journal sees a
  // new call on a clean tree instead of refusing to repeat the interrupted one.
  const fix = tool({
    name: "fix_issue",
    idempotent: true,
    description: "Give one issue to Tirion in its own git worktree and commit what it changed.",
    inputSchema: { key: "string", attempt: "number" },
    execute: (args) => {
      const issue = (readJson(paths.queue(), []) ?? []).find((i) => i.key === args.key) ?? args;
      const worktree = paths.work(issue.key);
      const branch = `night/${issue.key.toLowerCase()}`;
      const attempt = Number(args.attempt ?? 1);
      mkdirSync(dirname(worktree), { recursive: true });
      if (!existsSync(worktree)) {
        git(["worktree", "add", "-B", branch, worktree, "HEAD"], process.cwd());
        log(`fix ${issue.key}: attempt ${attempt}, worktree created at ${branch}`);
      } else {
        git(["reset", "--hard", "HEAD"], worktree);
        git(["clean", "-fd"], worktree);
        log(`fix ${issue.key}: attempt ${attempt}, worktree reset to the committed state`);
      }
      log(`fix ${issue.key}: attempt ${attempt} started, tirion on ${issue.rule} in ${issue.file}`);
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
      log(`fix ${issue.key}: attempt ${attempt} completed, ${dirty ? "committed on " + branch : "nothing to commit"}`);
      return { key: issue.key, branch, worktree, changed: Boolean(dirty) };
    },
  });

  const push = tool({
    name: "push_branch",
    description: "Push the branch so SonarQube can analyse it before the gate is read.",
    inputSchema: { key: "string", branch: "string" },
    execute: ({ key, branch }) => {
      try {
        const pushed = pushBranch(branch, paths.work(key));
        log(`push ${key}: ${pushed ? "branch " + branch + " is on the remote" : "no token, kept local"}`);
        return { key, branch, pushed };
      } catch (err) {
        const detail = String(err?.stderr ?? err?.message ?? err).replace(/\s+/g, " ").slice(0, 300);
        log(`push ${key}: failed, ${detail}`);
        throw err;
      }
    },
  });

  const verify = tool({
    name: "verify_issue",
    description: "Run the checks and read the quality gate for the branch.",
    inputSchema: { key: "string", branch: "string" },
    execute: async ({ key, branch }) => {
      const worktree = paths.work(key);
      // A fresh worktree has no dependencies, so the checks would fail for a reason
      // that has nothing to do with the change. Share the checkout's install.
      const deps = join(process.cwd(), "node_modules");
      if (existsSync(deps) && !existsSync(join(worktree, "node_modules"))) {
        symlinkSync(deps, join(worktree, "node_modules"), "dir");
        log(`verify ${key}: shared the checkout's node_modules with the worktree`);
      }
      // The checks need the node that runs this file, and on Actions that is the
      // setup-node install, which is not on the system path. The job links node and
      // npm into /usr/local/bin, so the checks run with a PATH of fixed, root-owned
      // directories, written out in full rather than built from wherever this
      // process happens to run: a PATH the agent could write to would let a fix
      // rewrite its own check.
      const checkEnv = { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: homedir() };
      const checks = spawnSync("sh", ["-c", cfg.checkCommand], {
        cwd: worktree,
        encoding: "utf8",
        timeout: 20 * 60 * 1000,
        env: checkEnv,
      });
      // Keep what the checks printed, so a red check names its own reason.
      const checkLog = join(runsDir, `checks-${key}.log`);
      writeFileSync(
        checkLog,
        `$ ${cfg.checkCommand}\nexit ${checks.status ?? "killed"}\n\n${checks.stdout ?? ""}${checks.stderr ?? ""}`,
      );
      const checksOk = checks.status === 0;
      // A file only lands with the commit-back, so a red check also prints to the
      // job log: that is where the reason is visible while the cycle is running.
      if (!checksOk) process.stdout.write(`verify ${key}: check output\n${(checks.stdout ?? "") + (checks.stderr ?? "")}\n`);
      log(`verify ${key}: checks ${checksOk ? "green" : "red"}, output in runs/checks-${key}.log`);
      return { key, branch, checksOk, gate: checksOk ? "PENDING" : "CHECKS_FAILED" };
    },
  });

  const pr = tool({
    name: "open_pr",
    description: "Push the branch and open a pull request, only when the gate passed.",
    inputSchema: { key: "string", branch: "string", gate: "string" },
    execute: async ({ key, branch, gate }) => {
      try {
        return await openPr({ key, branch, gate });
      } catch (err) {
        const detail = String(err?.stderr ?? err?.message ?? err).replace(/\s+/g, " ").slice(0, 300);
        log(`pr ${key}: failed, ${detail}`);
        throw err;
      }
    },
  });

  async function openPr({ key, branch, gate }) {
      const results = readJson(paths.results(), {});
      if (gate === "CHECKS_FAILED" || gate === "ERROR") {
        results[key] = { ...(results[key] ?? {}), branch, pr: null, reason: `gate ${gate}` };
        writeJson(paths.results(), results);
        log(`pr ${key}: held, gate is ${gate}`);
        return { key, opened: false, reason: `gate ${gate}` };
      }
      const worktree = paths.work(key);
      const pushed = pushBranch(branch, worktree);
      const issue = (readJson(paths.queue(), []) ?? []).find((i) => i.key === key) ?? {};
      const existing = await findOpenPullRequest(branch);
      const opened = existing ?? await openPullRequest({
        branch,
        draft: true,
        title: `Fix ${issue.rule ?? "issue"} in ${issue.file ?? "the code"}`,
        body: [
          `SonarQube issue: ${issue.rule ?? key} in ${issue.file ?? ""}`,
          ``,
          issue.message ?? "",
          ``,
          "Opened as a draft while the quality gate runs on this branch. It is marked ready only if the gate passes; otherwise it is closed with the gate result.",
        ].join("\n"),
      });
      if (!opened.number) {
        results[key] = { ...(results[key] ?? {}), branch, pushed, pr: null, reason: opened.reason ?? "no pull request" };
        writeJson(paths.results(), results);
        log(`pr ${key}: ${opened.reason ?? "no pull request"}`);
        return { key, opened: false, reason: opened.reason };
      }
      // SonarQube computes a pull request's gate against that pull request's head, and
      // it goes back to UNKNOWN when the branch moves, so waiting for a decided gate
      // is waiting for the verdict on this commit. The analysed revision is logged
      // as a diagnostic, not used as a second gate: the analyses endpoint does not
      // report pull-request revisions for this project.
      const headSha = git(["rev-parse", "HEAD"], worktree);
      // SonarQube answers NONE, not UNKNOWN, for a pull request it has not analysed
      // yet. Both mean "wait": only OK or an actual failure may decide the pull request.
      let current = await gateStatus({ pullRequest: opened.number });
      for (let i = 0; i < 24 && (current.status === "UNKNOWN" || current.status === "NONE"); i++) {
        await new Promise((r) => setTimeout(r, 10_000));
        current = await gateStatus({ pullRequest: opened.number });
      }
      const analysed = await analysisRevision({ pullRequest: opened.number });
      log(`pr ${key}: gate ${current.status} for head ${headSha.slice(0, 8)} (latest analysis on record ${String(analysed).slice(0, 8)})`);
      if (current.status === "UNKNOWN" || current.status === "NONE") {
        log(`pr ${key}: no gate after ${24 * 10}s, leaving the draft open rather than closing a change that may pass`);
        results[key] = { ...(results[key] ?? {}), branch, pushed, pr: opened.url, gate: current.status, reason: null };
        writeJson(paths.results(), results);
        return { key, opened: true, url: opened.url, gate: current.status };
      }
      if (current.status === "OK") {
        await markReady(opened.nodeId);
        log(`pr ${key}: gate ${current.status}, ready for review ${opened.url}`);
        results[key] = { ...(results[key] ?? {}), branch, pushed, pr: opened.url, gate: current.status, sha: headSha, reason: null };
        writeJson(paths.results(), results);
        return { key, opened: true, url: opened.url, gate: current.status };
      }
      await closePullRequest(opened.number, `Closed by the night crew: the quality gate on this branch came back ${current.status}. Nothing is merged without a passing gate.`);
      log(`pr ${key}: gate ${current.status}, pull request closed ${opened.url}`);
      results[key] = { ...(results[key] ?? {}), branch, pushed, pr: null, gate: current.status, reason: `gate ${current.status}` };
      writeJson(paths.results(), results);
      return { key, opened: false, url: opened.url, gate: current.status };
  }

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
