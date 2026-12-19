// Triage answers in prose more often than in bare JSON, so the queue parser
// accepts both and keeps only keys that are in the issue list.
// Fail closed: a model answer that names nothing usable queues nothing. An empty
// night is a valid night; the backlog is never a fallback.
export function pickKeys(text, known) {
  const allowed = new Set(known);
  const raw = String(text ?? "");
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(raw.slice(start, end + 1));
      const keys = parsed.filter((k) => typeof k === "string" && allowed.has(k));
      if (keys.length) return keys;
    } catch {
      // not JSON, fall through to the key scan
    }
  }
  const found = raw.match(/[A-Za-z0-9_-]{2,}/g) ?? [];
  const keys = [...new Set(found)].filter((k) => allowed.has(k));
  return keys;
}
