import {
  AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry,
  agentStep, defineWorkflow, inputStep, outputStep, toolStep,
} from "@future-agi/omega-core";
import { createModel } from "./model.mjs";
import { createTools } from "./tools.mjs";
import { checkpointStore } from "./state.mjs";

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
    "Six lines at most. Say what was fixed, what the quality gate said, what was held back and why, and what needs a person.",
    "Be honest about anything that did not work. No greeting, no sign-off.",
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
      toolStep("fix", "fix_issue", { arguments: { key: "{{input.key}}" } }),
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

export function createRunner(model = createModel(), checkpoint = null) {
  const tools = new ToolRegistry();
  for (const definition of createTools()) tools.register(definition);
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  return new AgentWorkflowRunner({
    runtime,
    agents: [triageSpec(model), reporterSpec(model)],
    ...(checkpoint ? { onEvent: (event) => checkpoint.save(event) } : {}),
  });
}

export { checkpointStore, createModel };
