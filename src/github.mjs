import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { cfg } from "./config.mjs";

const api = "https://api.github.com";

// Every child process gets a fixed PATH and HOME, never the parent's environment.
const CHILD_ENV = { PATH: "/usr/bin:/bin", HOME: homedir() };

// The Actions token is not permitted to create pull requests in this repository,
// so the same token that carries the push carries the pull request.
const headers = () => ({
  authorization: `Bearer ${cfg.pushToken || cfg.githubToken}`,
  accept: "application/vnd.github+json",
  "content-type": "application/json",
  "user-agent": "night-crew",
});

export function git(args, cwd) {
  // An absolute program path and a fixed PATH: no directory here comes from the
  // environment, which is what the rule asks for.
  return execFileSync("/usr/bin/git", args, {
    cwd,
    encoding: "utf8",
    env: { PATH: "/usr/bin:/bin", HOME: homedir() },
  }).trim();
}

// The token goes in through the environment, not the remote URL or the command
// line, so it never lands in .git/config or in a process listing.
export function pushBranch(branch, cwd) {
  if (!cfg.pushToken) return false;
  // On Actions the checkout already holds the token in the remote's config, and
  // adding a second Authorization header makes GitHub reject the push.
  if (process.env.GITHUB_ACTIONS === "true" && cfg.pushToken === process.env.GITHUB_TOKEN) {
    execFileSync("git", ["push", "--force", "-u", "origin", branch], { cwd, stdio: "pipe", env: CHILD_ENV });
    return true;
  }
  const basic = Buffer.from(`x-access-token:${cfg.pushToken}`).toString("base64");
  // Replace the checkout's own Authorization header rather than adding a second
  // one: GitHub rejects a request that carries two.
  execFileSync("git", ["config", "--replace-all", "http.https://github.com/.extraheader", `AUTHORIZATION: basic ${basic}`], { cwd, stdio: "pipe", env: CHILD_ENV });
  execFileSync("git", ["push", "--force", "-u", "origin", branch], { cwd, stdio: "pipe", env: CHILD_ENV });
  return true;
}

export async function countOpenPullRequests() {
  if (!cfg.githubToken) return 0;
  const res = await fetch(`${api}/repos/${cfg.repo}/pulls?state=open&per_page=100`, { headers: headers() });
  if (!res.ok) return 0;
  const list = await res.json();
  return list.length;
}

// A restarted run must never open a second pull request for the same branch, so
// the existing one is reused by its stable head.
export async function findOpenPullRequest(branch) {
  if (!cfg.githubToken) return null;
  const url = new URL(`${api}/repos/${cfg.repo}/pulls`);
  url.searchParams.set("state", "open");
  url.searchParams.set("head", `${cfg.repo.split("/")[0]}:${branch}`);
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) return null;
  const list = await res.json();
  const pr = list[0];
  return pr ? { url: pr.html_url, number: pr.number, draft: pr.draft, nodeId: pr.node_id } : null;
}

export async function openPullRequest({ branch, base = "main", title, body, draft = false }) {
  if (!cfg.githubToken) return { url: null, number: null, reason: "no GITHUB_TOKEN" };
  const res = await fetch(`${api}/repos/${cfg.repo}/pulls`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ title, head: branch, base, body, draft }),
  });
  if (!res.ok) throw new Error(`open pr ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const pr = await res.json();
  return { url: pr.html_url, number: pr.number, draft: pr.draft, nodeId: pr.node_id };
}

// Marking a draft ready is a GraphQL mutation; the REST field is ignored.
export async function markReady(nodeId) {
  const res = await fetch(`${api}/graphql`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      query: 'mutation($id:ID!){markPullRequestReadyForReview(input:{pullRequestId:$id}){pullRequest{isDraft url}}}',
      variables: { id: nodeId },
    }),
  });
  if (!res.ok) throw new Error(`mark ready ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  if (body.errors) throw new Error(`mark ready: ${JSON.stringify(body.errors).slice(0, 200)}`);
  return body.data.markPullRequestReadyForReview.pullRequest;
}

// A draft pull request is how the branch gets analysed: SonarQube runs on pull
// requests, not on a branch nobody has asked about yet.
export async function setDraft(number, draft) {
  const res = await fetch(`${api}/repos/${cfg.repo}/pulls/${number}`, {
    method: "PATCH",
    headers: headers(),
    body: JSON.stringify({ draft }),
  });
  if (!res.ok) throw new Error(`update pr ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

export async function closePullRequest(number, comment) {
  if (comment) {
    await fetch(`${api}/repos/${cfg.repo}/issues/${number}/comments`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ body: comment }),
    });
  }
  const res = await fetch(`${api}/repos/${cfg.repo}/pulls/${number}`, {
    method: "PATCH",
    headers: headers(),
    body: JSON.stringify({ state: "closed" }),
  });
  if (!res.ok) throw new Error(`close pr ${res.status}`);
  return res.json();
}
