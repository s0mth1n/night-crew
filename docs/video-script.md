# Three-minute demo script

0:00-0:20 Hook. Screen: the SonarQube project page, its open issues, gate green on main.
"Every night a SonarQube project collects issues nobody gets to. This is a crew of Omega agents that works that queue while you sleep, and refuses to open anything the quality gate does not pass."

0:20-0:50 Tirion builds. Screen: terminal, empty folder, `tirion --prompt "... build the night crew"`. Cut to the files appearing.
"Built with Tirion, Sonar's coding agent. It wrote the crew: the workflow, the tools, the tests. Every change it proposes from now on is written by Tirion too."

0:50-1:30 The crew works. Screen: the first cycle of Actions run 50557644685, in the repository log: collect 22 issues, 12 refused by rule, 2 queued, "attempt 1 started, tirion on githubactions:S8482", commit, push, "checks green".
"Omega runs the crew. Triage reads the issues and keeps only the rules on the allowlist: the first cycle of this night saw 22 open issues, refused 12 by name and left 2. The fixer hands each one to Tirion in its own worktree, and the verifier runs the checks."

1:30-2:10 Pull the plug. Screen: start the shift, `kill -9`, show the log stop mid-step, start again, show "attempt 2, worktree reset to the committed state", then "resumed and completed: one commit, one change".
"Kill it in the middle of a fix. Start it again. It resumes from the last saved step, resets the half-written worktree, and finishes the job once. The steps that cannot be repeated, like pushing and opening the pull request, are refused rather than replayed."

2:10-2:40 The gate decides. Screen: pull requests #19 and #20, each opened as a draft, each closed seconds later with "gate ERROR" in the log; then the SonarQube page for the project.
"Nothing merges until SonarQube passes it. Both of tonight's fixes came back ERROR on the gate, so both pull requests were closed with that result. Nothing reached main. A night that fixed nothing is a result, not something to hide."

2:40-3:00 The morning. Screen: runs/report-2026-12-20.md, then the six-hour run page with the two job timestamps.
"In the morning you get a report: what it fixed, what it refused to touch and why, and what needs you."
