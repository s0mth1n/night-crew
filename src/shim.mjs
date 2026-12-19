// Omega 1.5.0 sends prompt_cache_key on every chat-completions request. Gemini's
// OpenAI-compatible endpoint rejects unknown fields, so this shim forwards the
// request without it. Point MODEL_BASE_URL at this server.
import http from "node:http";
import { readFileSync } from "node:fs";

const upstream = process.env.UPSTREAM ?? "https://generativelanguage.googleapis.com/v1beta/openai";
const port = Number(process.env.SHIM_PORT ?? 8788);

function strip(body) {
  if (!body || typeof body !== "object") return body;
  const out = { ...body };
  delete out.prompt_cache_key;
  for (const key of ["tools", "messages"]) {
    if (Array.isArray(out[key])) {
      out[key] = out[key].map((item) => {
        if (!item || typeof item !== "object" || !item.cache_control) return item;
        const { cache_control, ...rest } = item;
        return rest;
      });
    }
  }
  return out;
}

function apiKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  if (process.env.GEMINI_KEY_FILE) return readFileSync(process.env.GEMINI_KEY_FILE, "utf8").trim();
  throw new Error("set GEMINI_API_KEY or GEMINI_KEY_FILE");
}

const server = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  let body = Buffer.concat(chunks);
  if ((req.headers["content-type"] ?? "").includes("application/json") && body.length) {
    try { body = Buffer.from(JSON.stringify(strip(JSON.parse(body.toString("utf8"))))); } catch { /* forward as-is */ }
  }
  try {
    const upstreamRes = await fetch(upstream + req.url.replace(/^\/v1/, ""), {
      method: req.method,
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey()}` },
      body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
    });
    res.writeHead(upstreamRes.status, { "content-type": upstreamRes.headers.get("content-type") ?? "application/json" });
    if (upstreamRes.body) for await (const chunk of upstreamRes.body) res.write(chunk);
    res.end();
  } catch (err) {
    res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: String(err?.message ?? err) } }));
  }
});

server.listen(port, "127.0.0.1", () => console.log(`shim listening on 127.0.0.1:${port} -> ${upstream}`));
