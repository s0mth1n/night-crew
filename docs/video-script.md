# Three-minute demo script

0:00-0:20 Hook. Screen: the SonarQube project page, 13 open security issues, gate green on main.
"Every night a SonarQube project collects issues nobody wants to fix. This is a crew of Omega agents that fixes them while you sleep, and refuses to merge anything the gate does not pass."

0:20-0:50 Tirion builds. Screen: terminal, empty folder, `tirion --prompt "... build the night crew"`. Cut to the files appearing.
"Built with Tirion, Sonar's coding agent. It wrote the crew: the workflow, the tools, the tests. Every change it proposes from now on is written by Tirion too."

0:50-1:30 The crew works. Screen: `node scripts/night.mjs` on the real repo. Show the log lines: collect 13 issues, triage picks one, "attempt 1 started, tirion on githubactions:S6505", commit, push, gate OK, PR opened.
"Omega runs the crew. Triage reads the issues and picks what is safe. The fixer hands each one to Tirion in its own worktree. The verifier runs the checks and then reads the real SonarQube gate on the pull request."

1:30-2:10 Pull the plug. Screen: start the shift, `kill -9`, show the log stop mid-step, start again, show "attempt 2, worktree reset to the committed state", then "resumed and completed: one commit, one change".
"Kill it in the middle of a fix. Start it again. It resumes from the last saved step, resets the half-written worktree, and finishes the job once. The steps that cannot be repeated, like pushing and opening the pull request, are refused rather than replayed."

2:10-2:40 The gate decides. Screen: PR #2, draft, then the gate comes back OK, then it is marked ready. Then a second issue whose gate fails: PR closed with the gate result.
"Nothing merges until SonarQube passes it. A change that fails the gate is closed with the reason in the pull request."

2:40-3:00 The morning. Screen: runs/report-2026-12-XX.md, the six-hour run page with timestamps.
"In the morning you get a report: what it fixed, what it refused to touch and why, and what needs you."
