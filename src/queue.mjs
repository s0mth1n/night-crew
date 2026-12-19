// Triage answers in prose more often than in bare JSON, so the queue parser
// accepts both and only keeps keys that exist in the issue list.
const KNOWN = new Set(["S1", "S2", "S3", "S4", "S5", "S6"]);

export function pickKeys(text) {
  const raw = String(text ?? "");
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(raw.slice(start, end + 1));
      const keys = parsed.filter((k) => typeof k === "string" && KNOWN.has(k));
      if (keys.length) return keys;
    } catch {
      // not JSON, fall through to the key scan
    }
  }
  const found = raw.match(/S\d+/g) ?? [];
  return [...new Set(found)].filter((k) => KNOWN.has(k));
}
