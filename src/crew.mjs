import { join } from "node:path";
import {
  AgentWorkflowRunner, FileOmegaDurableTaskJournalStore, OmegaRuntime, ProviderRegistry, ToolRegistry,
  agentStep, defineWorkflow, inputStep, outputStep, toolStep,
} from "@future-agi/omega-core";
import { createModel } from "./model.mjs";
import { createTools } from "./tools.mjs";
import { checkpointStore } from "./state.mjs";
import { ensureState } from "./log.mjs";

const triageSpec = (model) => ({
  id: "triage",
  name: "Triage",
  instructions: [
    "You are the triage agent of a SonarQube night crew.",
    "You get a JSON array of open issues. Reply with a JSON array of the keys that are safe to fix without a human:",
    "a fix that stays inside one file, does not change what the program does for its users, and does not touch secrets or permissions.",
    "Security issues count when the fix is local, such as pinning a version or narrowing a permission. Prefer the most serious.",
    "At most three keys, most useful first. Reply with the JSON array only.",
  ].join(" "),
  model: model.id,
  tools: [],
});

const reporterSpec = (model) => ({
  id: "reporter",
  name: "Reporter",
  instructions: [
    "Write the morning report for the developer who was asleep.",
    "Start with what the crew refused to touch and the reason for each, then what it fixed and the gate result for each.",
    "A line that says held 2 with the gate unknown is better than a line that claims a fix.",
    "Keep every link that is given to you. Eight lines at most. Be honest about what went wrong.",
    "No greeting, no sign-off.",
  ].join(" "),
  model: model.id,
  tools: [],
});

export function pickWorkflow(model) {
  return defineWorkflow({
    id: "pick",
    name: "Pick the night's issues",
    steps: [
      inputStep(),
      toolStep("collect", "collect_issues", { arguments: { repo: "{{input.repo}}" } }),
      agentStep("triage", triageSpec(model), { input: "Open issues: {{nodes.collect.content.issues}}" }),
      toolStep("queue", "save_queue", { arguments: { keys: "{{nodes.triage.content}}" } }),
      outputStep("picked", { inputFrom: "nodes.queue.content" }),
    ],
  }).workflow;
}

export function issueWorkflow(model) {
  return defineWorkflow({
    id: "issue",
    name: "Fix one issue",
    steps: [
      inputStep(),
      toolStep("fix", "fix_issue", { arguments: { key: "{{input.key}}", attempt: "{{input.attempt}}" } }),
      toolStep("push", "push_branch", { arguments: { key: "{{input.key}}", branch: "{{nodes.fix.content.branch}}" } }),
      toolStep("verify", "verify_issue", {
        arguments: { key: "{{input.key}}", branch: "{{nodes.fix.content.branch}}" },
      }),
      toolStep("pr", "open_pr", {
        arguments: { key: "{{input.key}}", branch: "{{nodes.fix.content.branch}}", gate: "{{nodes.verify.content.gate}}" },
      }),
      outputStep("done", { inputFrom: "nodes.pr.content" }),
    ],
  }).workflow;
}

export function reportWorkflow(model) {
  return defineWorkflow({
    id: "report",
    name: "Morning report",
    steps: [
      inputStep(),
      agentStep("report", reporterSpec(model), { input: "Tonight: {{input.summary}}" }),
      toolStep("save", "write_report", { arguments: { text: "{{nodes.report.content}}" } }),
      outputStep("saved", { inputFrom: "nodes.save.content" }),
    ],
  }).workflow;
}

// Two layers of durability. The checkpoint stops a finished node from running
// again; the tool journal answers a succeeded tool call from its record and
// refuses to re-run one that was started and never finished, so a kill inside a
// single node does not repeat its side effects.
export function createRunner(model = createModel(), checkpoint = null, journalId = null) {
  // One run id per night: the journal keys results by tool and arguments inside a
  // run, so two nights sharing one would read each other's answers.
  const night = `night-${new Date().toISOString().slice(0, 10)}`;
  const tools = new ToolRegistry();
  for (const definition of createTools()) tools.register(definition);
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  const journal = {
    // The SQLite store needs a driver this project does not ship, so the file store
    // carries the journal; it is single-host, which a checkout per job is.
    store: new FileOmegaDurableTaskJournalStore(join(ensureState(), "tool-journal.json")),
    runId: `${night}-${journalId ?? checkpoint?.name ?? "crew"}` ,
  };
  return new AgentWorkflowRunner({
    runtime,
    agents: [triageSpec(model), reporterSpec(model)],
    journal,
    ...(checkpoint ? { onEvent: (event) => checkpoint.save(event) } : {}),
  });
}

export { checkpointStore, createModel };
