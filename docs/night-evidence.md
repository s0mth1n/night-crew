# Raw material from the night that ran

Everything here is copied from the night's own log and from GitHub and SonarQube, with the
timestamps as recorded. Nothing is retyped from memory, and nothing is summarised in place of the
line itself. The source of each block is named above it.

Night: Actions run [50627913765](https://github.com/s0mth1n/night-crew/actions/runs/50627913765) on
commit `2fce92a7`, 20 December 2026. First half 12:55:41Z to 15:56:23Z, second half 15:56:30Z to
18:57:00Z: six hours and one minute of unattended job time.

## One full cycle, first half

Source: `runs/night-shift-50627913765-first-half.log` (in this repository, and on
`night-crew/state`).

```
2026-12-20T12:56:06.048Z [run 50627913765/first-half] shift start: 2026-12-20T12:56:06.048Z, window ends 2026-12-20T15:56:06.048Z, run every 20 min
2026-12-20T12:56:06.048Z [run 50627913765/first-half] shift: due-run 2026-12-20T12:56:06.048Z
2026-12-20T12:56:07.464Z [run 50627913765/first-half] run start for s0mth1n/night-crew
2026-12-20T12:56:07.992Z [run 50627913765/first-half] collect: 11 open issues (sonarqube)
2026-12-20T12:56:09.003Z [run 50627913765/first-half] queue: AaKMZBZaS6vKHFKCUhNI githubactions:S8482, refused 1 issue(s) by rule
2026-12-20T12:56:09.009Z [run 50627913765/first-half] picked: {"count":1,"keys":["AaKMZBZaS6vKHFKCUhNI"]}
2026-12-20T12:56:09.033Z [run 50627913765/first-half] fix AaKMZBZaS6vKHFKCUhNI: attempt 1, worktree created at night/aakmzbzas6vkhfkcuhni
2026-12-20T12:56:09.033Z [run 50627913765/first-half] fix AaKMZBZaS6vKHFKCUhNI: attempt 1 started, tirion on githubactions:S8482 in .github/workflows/night-shift.yml
2026-12-20T12:56:14.008Z [run 50627913765/first-half] fix AaKMZBZaS6vKHFKCUhNI: tirion completed/success
2026-12-20T12:56:14.025Z [run 50627913765/first-half] fix AaKMZBZaS6vKHFKCUhNI: attempt 1 completed, committed on night/aakmzbzas6vkhfkcuhni
2026-12-20T12:56:15.181Z [run 50627913765/first-half] push AaKMZBZaS6vKHFKCUhNI: branch night/aakmzbzas6vkhfkcuhni is on the remote
2026-12-20T12:56:15.196Z [run 50627913765/first-half] verify AaKMZBZaS6vKHFKCUhNI: shared the checkout's node_modules with the worktree
2026-12-20T12:56:15.587Z [run 50627913765/first-half] verify AaKMZBZaS6vKHFKCUhNI: checks green, output in runs/checks-AaKMZBZaS6vKHFKCUhNI.log
2026-12-20T12:56:16.393Z [run 50627913765/first-half] pr AaKMZBZaS6vKHFKCUhNI: gate OK for head 009c5e0c (latest analysis on record 2fce92a7)
2026-12-20T12:56:16.606Z [run 50627913765/first-half] pr AaKMZBZaS6vKHFKCUhNI: gate OK, ready for review https://github.com/s0mth1n/night-crew/pull/24
2026-12-20T12:56:16.610Z [run 50627913765/first-half] issue AaKMZBZaS6vKHFKCUhNI: succeeded
2026-12-20T12:56:17.637Z [run 50627913765/first-half] run end: succeeded, 1 issue(s) held without a pull request
2026-12-20T12:56:17.670Z [run 50627913765/first-half] shift: run 1 finished with exit 1
```

The cycle takes eleven seconds from "due-run" to the pull request being ready.

## The checks it ran, and what they printed

Source: `runs/checks-AaKMZBZaS6vKHFKCUhNI.log` (in this repository).

```
$ npm test
exit 0

> night-crew@0.1.0 test
> node --test tests/*.test.mjs

TAP version 13
# Subtest: reads a plain JSON array
ok 1 - reads a plain JSON array
```

## The pull request Tirion's change opened, and the gate result

Source: https://github.com/s0mth1n/night-crew/pull/24 and SonarQube Cloud's bot comment on it.

- Branch `night/aakmzbzas6vkhfkcuhni`, one commit, opened 12:56:03Z as a draft.
- SonarQube's bot on that pull request: "Quality Gate passed", 0 new issues, 0 accepted issues, 0
  security hotspots, 0.0% coverage on new code, 0.0% duplication on new code.
- The crew then marked it ready for review, which it only does when the gate passes on the branch.
- The log line that ties the two together: `pr ...: gate OK for head 009c5e0c (latest analysis on
  record 2fce92a7)`.

## The restart: the second half's first cycle

Source: `runs/night-shift-50627913765-second-half.log`. The second job checks out `night-crew/state`,
which is the state the first job pushed, and reads the schedule from there.

```
2026-12-20T15:57:00.349Z [run 50627913765/second-half] shift start: 2026-12-20T15:57:00.348Z, window ends 2026-12-20T18:57:00.349Z, run every 20 min
2026-12-20T15:59:00.443Z [run 50627913765/second-half] shift: due-run 2026-12-20T15:59:00.443Z
2026-12-20T15:59:02.515Z [run 50627913765/second-half] collect: 0 open issues (sonarqube)
2026-12-20T15:59:03.803Z [run 50627913765/second-half] queue: empty, refused 0 issue(s) by rule
2026-12-20T15:59:03.810Z [run 50627913765/second-half] picked: {"count":0,"keys":[]}
2026-12-20T15:59:04.666Z [run 50627913765/second-half] report: runs/report-2026-12-20.md
2026-12-20T15:59:04.670Z [run 50627913765/second-half] run end: succeeded, every issue that was worked has a pull request
2026-12-20T15:59:04.708Z [run 50627913765/second-half] shift: run 1 finished with exit 0
```

By the time the second half started, the project's issue count was 0, so this cycle had nothing to do
and said so. The first half had one allowed issue and held it in all nine of its cycles rather than
opening a duplicate pull request.

## What is not in here

The morning report is `runs/report-2026-12-20.md`, written by the crew at the end of each cycle. The
night's full log for each half is in `runs/` next to this file. Nothing in this document is a claim
about what the project's gate looked like at any other time: the gate on `main` was taken to passing
by the crew's own pull requests #24 and #8, by #28, and by `86da6a48`, and that is described in the
README.
