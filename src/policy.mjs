// The rules the crew works under, in one place: which rules it may touch, how
// many issues one night may take, and the reason for every refusal. Pure
// functions on purpose - a refusal can be tested without a model or a network.
import { ALLOWED } from "./rules.mjs";

export const MAX_PER_NIGHT = 3;

export function budgetLeft(taken, max = MAX_PER_NIGHT) {
  return Math.max(0, max - taken);
}

// A file the crew may edit has to be a path inside the repository: no absolute
// paths, no climbing out of the checkout, nothing from outside the project.
export function insideRepo(file) {
  const path = String(file ?? "");
  if (!path) return false;
  if (path.startsWith("/") || path.startsWith("\\")) return false;
  if (path.split(/[\\/]/).includes("..")) return false;
  return true;
}

export function decide(issue, context = {}) {
  const taken = context.taken ?? 0;
  const max = context.max ?? MAX_PER_NIGHT;
  const attempted = context.attempted ?? new Set();
  const rule = issue?.rule;
  if (!rule) return { allowed: false, reason: "the issue names no rule" };
  if (!ALLOWED.has(rule)) return { allowed: false, reason: `rule ${rule} is not on the crew's allowlist` };
  if (!insideRepo(issue.file)) return { allowed: false, reason: `the issue is not inside the repository: ${issue.file ?? "no file"}` };
  if (attempted.has(issue.key)) return { allowed: false, reason: `already attempted tonight: ${issue.key}` };
  if (budgetLeft(taken, max) === 0) return { allowed: false, reason: `the night's budget of ${max} is spent` };
  return { allowed: true, reason: ALLOWED.get(rule) };
}

// The report needs the refusals grouped, not one line each: a judge reads
// "refused 7 by rule" faster than seven identical lines.
export function summarise(decisions) {
  const out = { allowed: 0, refused: 0, byReason: {} };
  for (const d of decisions) {
    if (d.allowed) { out.allowed += 1; continue; }
    out.refused += 1;
    out.byReason[d.reason] = (out.byReason[d.reason] ?? 0) + 1;
  }
  return out;
}
