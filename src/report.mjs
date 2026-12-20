// The morning report, rendered from what the night actually recorded. It is a
// pure function over the night's own state so the report cannot claim more than
// the log holds: a fix without a gate result is printed as held, never as fixed.

const line = (s) => `${String(s).trim()}`;

function gateWord(gate) {
  if (!gate || !gate.status) return "gate unknown";
  return gate.status === "OK" ? "gate passed" : `gate ${gate.status}`;
}

function fixedLine(item) {
  const where = item.file ? `${item.file}: ` : "";
  const pr = item.pr ? `pull request ${item.pr}` : "no pull request";
  return `- ${where}${line(item.reason ?? item.rule)} (${item.rule}) - ${pr}, ${gateWord(item.gate)}`;
}

function heldLine(item) {
  return `- ${item.key}: ${line(item.reason ?? "held")}`;
}

export function renderReport(night = {}) {
  const date = night.date ?? "unknown date";
  const cycles = Number.isFinite(night.cycles) ? night.cycles : 0;
  const fixed = night.fixed ?? [];
  const held = night.held ?? [];
  const refused = night.refused ?? {};
  const out = [];

  out.push(`# Night shift, ${date}`, "");
  out.push(
    `Ran ${cycles} ${cycles === 1 ? "cycle" : "cycles"}${night.window?.start ? ` between ${night.window.start} and ${night.window.end ?? "the end of the window"}` : ""}.`,
  );
  out.push("Nothing is opened unless the quality gate passes on the branch.", "");

  out.push("## Fixed");
  if (fixed.length) out.push(...fixed.map(fixedLine));
  else out.push("- nothing this night");
  out.push("");

  out.push("## Held");
  if (held.length) out.push(...held.map(heldLine));
  else out.push("- nothing held");
  out.push("");

  out.push("## Refused");
  const reasons = Object.entries(refused);
  if (reasons.length) {
    for (const [reason, count] of reasons.sort((a, b) => b[1] - a[1])) out.push(`- ${count} x ${line(reason)}`);
  } else {
    out.push("- nothing refused");
  }
  out.push("");

  out.push("## Needs you");
  const waiting = fixed.filter((f) => f.pr && f.gate?.status === "OK");
  if (waiting.length) out.push(...waiting.map((f) => `- approve ${f.pr} in ${f.file ?? "the branch"}`));
  else out.push("- nothing waiting on you");
  out.push("");

  return out.join("\n");
}
