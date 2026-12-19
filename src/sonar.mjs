import { cfg } from "./config.mjs";

// The public API answers without a token; send no Authorization header at all
// rather than an empty one, which a 401 would follow.
const headers = () => (cfg.sonarToken
  ? { authorization: `Basic ${Buffer.from(`${cfg.sonarToken}:`).toString("base64")}` }
  : {});

export async function fetchIssues({ pageSize = 50 } = {}) {

  const url = new URL("/api/issues/search", cfg.sonarHost);
  url.searchParams.set("componentKeys", cfg.sonarProject);
  url.searchParams.set("statuses", "OPEN,CONFIRMED");
  url.searchParams.set("types", "CODE_SMELL,BUG,VULNERABILITY");
  url.searchParams.set("ps", String(pageSize));
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) throw new Error(`sonar issues ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  return (body.issues ?? []).map((i) => ({
    key: i.key,
    rule: i.rule,
    file: i.component?.split(":").pop() ?? "",
    line: i.line ?? null,
    severity: i.severity,
    type: i.type,
    message: i.message,
  }));
}

export async function gateStatus({ branch = "main" } = {}) {
  if (process.env.CREW_FAKE_GATE) return { status: process.env.CREW_FAKE_GATE, conditions: [] };
  const url = new URL("/api/qualitygates/project_status", cfg.sonarHost);
  url.searchParams.set("projectKey", cfg.sonarProject);
  url.searchParams.set("branch", branch);
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) return { status: "UNKNOWN", conditions: [], reason: `sonar gate ${res.status}` };
  const body = await res.json();
  return {
    status: body.projectStatus?.status ?? "UNKNOWN",
    conditions: (body.projectStatus?.conditions ?? []).map((c) => ({ metric: c.metricKey, status: c.status, actual: c.actualValue })),
  };
}
