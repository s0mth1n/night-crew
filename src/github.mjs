import { execFileSync } from "node:child_process";
import { cfg } from "./config.mjs";

const api = "https://api.github.com";

const headers = () => ({
  authorization: `Bearer ${cfg.githubToken}`,
  accept: "application/vnd.github+json",
  "content-type": "application/json",
  "user-agent": "night-crew",
});

export function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

// The token goes in through the environment, not the remote URL or the command
// line, so it never lands in .git/config or in a process listing.
export function pushBranch(branch, cwd) {
  if (!cfg.githubToken) return false;
  const basic = Buffer.from(`x-access-token:${cfg.githubToken}`).toString("base64");
  execFileSync("git", ["push", "-u", "origin", branch], {
    cwd,
    env: {
      ...process.env,
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
      GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
    },
    stdio: "pipe",
  });
  return true;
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
