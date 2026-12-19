import { cfg } from "./config.mjs";

const auth = () => ({ authorization: `Basic ${Buffer.from(`${cfg.sonarToken}:`).toString("base64")}` });

export async function fetchIssues({ pageSize = 50 } = {}) {
  if (!cfg.sonarToken) return null;
  const url = new URL("/api/issues/search", cfg.sonarHost);
  url.searchParams.set("componentKeys", cfg.sonarProject);
  url.searchParams.set("statuses", "OPEN,CONFIRMED");
  url.searchParams.set("types", "CODE_SMELL,BUG,VULNERABILITY");
  url.searchParams.set("ps", String(pageSize));
  const res = await fetch(url, { headers: auth() });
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
  if (!cfg.sonarToken) {
    // Offline path used by scripts/demo-crash.mjs. A real run reads the gate from SonarQube.
    if (process.env.CREW_FAKE_GATE) return { status: process.env.CREW_FAKE_GATE, conditions: [] };
    return { status: "UNKNOWN", conditions: [], reason: "no SONAR_TOKEN" };
  }
  const url = new URL("/api/qualitygates/project_status", cfg.sonarHost);
  url.searchParams.set("projectKey", cfg.sonarProject);
  url.searchParams.set("branch", branch);
  const res = await fetch(url, { headers: auth() });
  if (!res.ok) return { status: "UNKNOWN", conditions: [], reason: `sonar gate ${res.status}` };
  const body = await res.json();
  return {
    status: body.projectStatus?.status ?? "UNKNOWN",
    conditions: (body.projectStatus?.conditions ?? []).map((c) => ({ metric: c.metricKey, status: c.status, actual: c.actualValue })),
  };
}
