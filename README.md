# night-crew

A night shift for a SonarQube project. Agents read the open issues while you sleep, pick the safe ones, hand each to Tirion, and open a pull request only when the SonarQube quality gate on that branch passes. In the morning you get a report instead of a wall of notifications.

Built for the WeMakeDevs Night Shift hackathon. The agents run on [Omega](https://github.com/future-agi/omega). Every code change goes through Tirion.

## The crew

- **triage** reads the open issues and keeps the ones whose rule is on the crew's allowlist. Everything else is refused by name, with the rule and the reason recorded in the report. An answer that names nothing usable produces an empty night, not the whole backlog.
- **fixer** runs `tirion --prompt` in a git worktree, one branch per issue, and commits what Tirion wrote.
- **verifier** runs the project's checks in that worktree.
- **reporter** writes the morning report from what actually happened, including what was held back.

triage and reporter are the model-driven agent steps; fixer and verifier are tool steps in the same Omega workflow.

## What it will and will not touch

The crew fixes a named set of rules and nothing else. This is deliberate: a wrong fix costs more than an unfixed issue, so the safe answer is usually "not tonight".

| Rule | What the fix is |
| --- | --- |
| `javascript:S1128` | remove an unused import |
| `javascript:S1481` | remove an unused local variable |
| `javascript:S1854` | remove a useless assignment |
| `javascript:S3626` | remove a redundant jump |
| `javascript:S4036` | run a command with a PATH of fixed, unwriteable directories |
| `javascript:S6582` | use optional chaining instead of a chain of checks |
| `githubactions:S6505` | stop lifecycle scripts running during install |
| `githubactions:S6506` | require https on a download |
| `githubactions:S8233` | move write permissions from the workflow to the job |
| `githubactions:S8543` | pin dependency versions |
| `githubactions:S8482` | verify a downloaded artifact before running it |

Every other rule, including every security rule the crew has no safe mechanical fix for, is refused with `rule <key> is not on the crew's allowlist` and appears in the morning report under what was refused.

The SonarQube gate is the last word. A branch goes up as a draft pull request, SonarQube analyses it, the crew reads the gate, and the pull request is marked ready only if the gate says OK. Anything else is closed with the gate result in a comment.

## Run it cold

```
node --version          # 22.18 or newer
npm install
cp .env.example .env    # then fill it in
node scripts/night.mjs
```

Run the same command again and it resumes. Without a SonarQube project it reads `fixtures/issues.json`, which is how the crash test runs.

## Kill it and start it again

```
npm run demo:crash
```

That copies the project to a temp directory, kills the crew with SIGKILL in the middle of the first fix, starts it again, and prints how many times each step ran. The step that was in flight is retried; everything already finished is not.

To do it by hand in a real run:

```
node scripts/night.mjs &          # start the night
kill -9 %1                        # pull the plug
node scripts/night.mjs            # it carries on from the last saved step
```

Checkpoints live in `.nightshift/checkpoint-<phase>.json`, written to a temp file and renamed, so a kill mid-write leaves the previous one intact. They are private to the machine and kept out of git. What the shift commits is `runs/` plus `.nightshift/schedule.json` and `.nightshift/results.json`, and it pushes them to a branch of their own, `night-crew/state`, which the second job checks out. That is what lets the second job continue the first one's night, and it is why a night never touches `main`.

## Built with Tirion

Every change the crew proposes is written by Tirion running inside the issue's worktree:

```
tirion --prompt "<issue>" --mode build --access workspace \
  --prompt-permission-mode fail-on-ask \
  --build-provider-profile google --build-base-model gemini-3.5-flash-lite \
  --max-output-tokens 8192 --session-id <night-crew-DATE-ISSUE> --resume-existing \
  --result-file runs/tirion-<issue>.json
```

- `fail-on-ask` means a request that needs a person ends the call instead of hanging; the crew records that issue as held and does not retry it.
- The route is fixed, so automatic model routing is off and the cost of a night is predictable.
- `TIRION_SESSION_COST_CAP_USD` is set to 2 dollars per session as a backstop.
- The result file is read alongside the exit code: `outcome.status`, `exit_classification` (`success`, `incomplete`, `failure`, `permission_fail`, `budget_cap`, `connection_lost`, `cancelled`) and `incomplete.had_tool_successes` are written into the night's log for every fix. Nothing is retried on its own: an issue that fails is held and named in the report, so a lost connection can be rerun by hand and a budget cap is not retried.
- A session belongs to a workspace and each issue has its own worktree, so the night keeps one session per issue, recorded in `.nightshift/tirion-sessions.json` and exported to `docs/tirion/<issue>/` when the shift ends.

The log line for each fix names the rule, the file, the attempt number, the session and the classification; the full transcript of each call is in `runs/tirion-<issue>.log`. The pull requests the crew opened for real SonarQube issues are #24 (`githubactions:S8482`, merged after the gate passed on it), #19 and #20 (both closed when the gate on the branch came back ERROR), and #1, a hand-made dry run from before the project was connected whose gate was never read.

## SonarQube

- Project: https://sonarcloud.io/project/overview?id=s0mth1n_night-crew
- Gate: Sonar way (the event gate, unmodified). Automatic Analysis is on, so every push and every pull request is analysed without a scanner in CI.
- Gate status is read from `/api/qualitygates/project_status` for the branch, unauthenticated, for this public project.

Gate status on `main`: see the badge below. It applies to the commit it links to, not to the whole history.

[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=s0mth1n_night-crew&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=s0mth1n_night-crew)

## The six-hour run

`.github/workflows/night-shift.yml` runs `scripts/shift.mjs` in two chained jobs of three hours each. The shift is a worker: it runs the crew every 20 minutes, writes `lastRunAt` to `.nightshift/schedule.json` before it sleeps, and stops when its window ends. A duplicate start or a restart reads the same file, so a night still gets one run per interval. The second job starts from the state the first one committed, which is the same resume path the crash test exercises.

The night for this submission is Actions run [50627913765](https://github.com/s0mth1n/night-crew/actions/runs/50627913765) on commit `2fce92a7`, 20 December 2026.

| Job | Started (UTC) | Finished (UTC) | Elapsed | Conclusion |
| --- | --- | --- | --- | --- |
| first-half | 12:55:41 | 15:56:23 | 3h 00m 42s | success |
| second-half | 15:56:30 | 18:57:12 | 3h 00m 42s | success |

What the night's own log records:

- **Nine cycles in the first half**, twenty minutes apart, each committed to `night-crew/state` as it finished. Every cycle collected the same 11 open Sonar issues, and the allowlist left one of them, `githubactions:S8482`, inside what the crew may touch. The first cycle fixed it: Tirion wrote the change in its own worktree (`night/aakmzbzas6vkhfkcuhni`), the checks ran green in that worktree with their output kept in `runs/checks-AaKMZBZaS6vKHFKCUhNI.log`, the gate on that branch answered OK, and pull request #24 went up ready for review. The later eight cycles found the issue already fixed and held it rather than opening a second pull request.
- **The second half started from the state the first half pushed** and logged nine cycles of its own, twenty minutes apart, all of them exit 0; its last line is `shift end: 2026-12-20T18:57:08.388Z, 9 runs in this window`. By then the project's issue count was 0, so every one of those cycles collected nothing and reported an empty night. The crew held that empty backlog for the rest of the six hours instead of inventing work.

Run 27 is what its log says: one fix, eight cycles that held it, then an empty backlog. The rest of the gate work is separate from the night and should be read separately. The crew's own pull requests [#24](https://github.com/s0mth1n/night-crew/pull/24) (`githubactions:S8482`) and [#8](https://github.com/s0mth1n/night-crew/pull/8) (`githubactions:S8233`) are merged. The findings left after those were fixed directly rather than by the crew, in [#28](https://github.com/s0mth1n/night-crew/pull/28) (the installer pinned to a commit and checked with sha256, `npm ci --ignore-scripts`) and in `86da6a48` (the checks run with a fixed PATH). At the time of writing, `main` passes the event's gate and the project has 0 open Sonar issues; the badge above links to the analysis it is read from.

An earlier night is in `runs/` too: [run 50557644685](https://github.com/s0mth1n/night-crew/actions/runs/50557644685) ran the same six hours, but both of its jobs failed at their commit-back step and the two fixes it opened (#19 and #20) were closed when the gate came back ERROR. Its log stays here rather than being deleted.

### Where a night's log lives

The workflow commits `runs/` to the `night-crew/state` branch. The log for the night above is also in `runs/night-shift-50627913765.log` on `main`: a short header naming both jobs and the run, then both job logs unedited, so you can read the six hours without opening Actions. A night that ran before that change has its log only in its Actions job page: pull request #8 (`githubactions:S8233`, since merged) is one of those. It came from [run 13](https://github.com/s0mth1n/night-crew/actions/runs/50481907996): that run's first-half job log names the worktree branch `night/aakmzbzas6vkhfkcuhno` the pull request was opened from, and the commit on it is dated 11:39:06Z, inside the job's 11:29:49Z to 14:30:22Z window, which ended `success`. That log is the Actions job page, not a file in `runs/`.

## Morning report

`runs/report-YYYY-MM-DD.md` is committed by the workflow, so the report in the repository is the report the crew wrote that night. The report for the night above is `runs/report-2026-12-20-run-50627913765.md`, copied from the state branch; it is what a quiet night's report says, that nothing was worked and nothing was fixed. `runs/report-2026-12-20.md` is the report an earlier night wrote, and it is kept as it was rather than overwritten.

## Other AI tools used

- Tirion (Sonar) writes every code change the crew proposes. Every pull request the crew opens is Tirion's work: the crew hands it one issue, it writes the diff in a git worktree, and the crew opens the pull request only when the checks and the SonarQube gate pass on that branch.
- Omega (Future AGI) runs the agents, the workflow, the checkpoints and the resume.
- Gemini 3.5 Flash-Lite, free tier, through a small shim in `src/shim.mjs`. This is a known Omega bug, not a design choice: 1.5.0 sends `prompt_cache_key` on chat-completions requests and Gemini's OpenAI-compatible endpoint rejects unknown fields with a 400. The fix merged upstream after the 1.5.0 tag, so a 1.5.0 install still needs the shim.
- Claude Code wrote the first version of this repository's scaffolding, before the crew was switched on.
- The code that Tirion did not write was written directly by Claude, Anthropic's assistant, working for the project owner: `src/policy.mjs` and `src/report.mjs` with their tests, the git and state handling in `scripts/shift.mjs`, the workflow's install and PATH steps, and this README. It is listed here rather than left implied, because the crew's pull requests are Tirion's work and these are not.

## What it does not do

- It does not push code to the default branch. Everything goes through a pull request. The workflow does commit `runs/` and two small state files to the `night-crew/state` branch, so the log of the night is in the repository without touching `main`.
- It does not decide a fix is correct. It runs your checks and reads the gate; a person still reads the diff.
- It does not touch secrets, and it does not widen a permission. The one permissions rule on the allowlist, `githubactions:S8233`, narrows a workflow's write access by moving it from the workflow to the job. Everything else that changes behaviour is refused.

## Licence

MIT.
