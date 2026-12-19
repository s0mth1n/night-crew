import { execFileSync } from "node:child_process";
import { cfg } from "./config.mjs";

const api = "https://api.github.com";

function headers() {
  return {
    authorization: `Bearer ${cfg.githubToken}`,
    accept: "application/vnd.github+json",
    "content-type": "application/json",
    "user-agent": "night-crew",
  };
}

export function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

export async function openPullRequest({ branch, base = "main", title, body }) {
  if (!cfg.githubToken) return { url: null, number: null, reason: "no GITHUB_TOKEN" };
  const res = await fetch(`${api}/repos/${cfg.repo}/pulls`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ title, head: branch, base, body }),
  });
  if (!res.ok) throw new Error(`open pr ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const pr = await res.json();
  return { url: pr.html_url, number: pr.number };
}
