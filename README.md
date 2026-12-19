# night-crew

A night shift for a SonarQube project. Four agents read the project's open issues while you sleep, pick the safe ones, hand each to [Tirion](https://sonar.com) to fix, run the checks, and open a pull request only when the quality gate on that branch passes. In the morning you get a report instead of a wall of notifications.

Built for the WeMakeDevs Night Shift hackathon. The agents run on [Omega](https://github.com/future-agi/omega) and every code change is written by Tirion.

## The crew

- **triage** reads the open issues and keeps the ones that are safe to fix without a person: one-file code smells and small bugs, nothing that changes public behaviour.
- **fixer** is not a model agent. It runs `tirion --prompt` in a git worktree, one branch per issue, and commits what Tirion wrote.
- **verifier** runs the project's checks in that worktree and reads the SonarQube quality gate for the branch.
- **reporter** writes the morning report from what actually happened, including what was held back.

The gate is the gatekeeper. A branch that does not pass it never becomes a pull request; it goes into the report as held.

## How a night runs

1. `pick` reads the issues and saves tonight's queue to `.nightshift/queue.json`.
2. For each queued issue, `fix -> verify -> pr` runs as one Omega workflow in its own worktree.
3. `report` writes `runs/report-YYYY-MM-DD.md`.

Every step appends a timestamped line to `runs/night-shift.log`, so the log is a record of the night, not a summary written afterwards.

## Crash safety

Each phase checkpoints to `.nightshift/checkpoint-<phase>.json` after every superstep, written to a temp file and renamed so a kill mid-write leaves the previous checkpoint intact.

Run the same command again and each phase resumes from its last saved step. Finished issues are skipped; the issue that was in flight is retried from its own checkpoint.

```
npm run demo:crash
```

That script copies the project to a temp directory, kills the crew with SIGKILL during the first fix, restarts it, and prints how many times each step ran. It uses the offline stub for Tirion and the echo model, so it costs nothing and needs no keys.

## Run it

```
node --version   # 22.18 or newer
npm install
cp .env.example .env
```

Then, in a project you want the crew to work on:

```
node scripts/night.mjs
```

Run it again to resume. Without `SONAR_TOKEN` it works from `fixtures/issues.json`, which is how the demo runs.

## Model

The agents talk to any OpenAI-compatible endpoint. `src/shim.mjs` sits in front of it because Omega 1.5.0 sends `prompt_cache_key` on every request and Gemini's OpenAI-compatible endpoint rejects unknown fields with a 400. The shim drops that field and forwards the rest.

```
GEMINI_API_KEY=... node src/shim.mjs &
MODEL=live node scripts/night.mjs
```

Tirion talks to Gemini directly, no shim needed: `tirion auth set google` once, then `--build-provider-profile google`.

## The six-hour run

`.github/workflows/night-shift.yml` runs the crew in two chained jobs of three hours each. The second job starts from the state the first one committed, which is the same resume path the crash test exercises. The workflow commits `runs/` and `.nightshift/` back to the branch it works on, so the log in the repository is the log of the night.

## What it does not do

- It does not push to the default branch. Everything goes through a pull request.
- It does not decide that a fix is correct. It runs your checks and reads the gate; a human still reads the diff.
- It does not work on security hotspots or anything that changes behaviour. Triage drops those.

## Licence

MIT.
