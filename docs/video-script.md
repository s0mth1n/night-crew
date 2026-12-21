# Demo video: the shot list

This is the shot list the demo was cut from, not the video itself. The delivered video is one minute
and nineteen seconds (78.92 s), H.264 1280x720 with narration, and it follows this order in a shorter
cut: the title, the night's own log, Tirion's recorded session, the gate, the pull-the-plug test, and
the closing card. It is submitted as a link with the entry, not stored in this repository.

Every timestamp below is a line in `runs/night-shift-50627913765-first-half.log`, and nothing here is
staged.

0:00-0:20 Hook. Screen: the SonarQube project page for s0mth1n_night-crew, its open issues, and the
green gate badge on main.
"Every night a SonarQube project collects issues nobody gets to. This is a crew of Omega agents that
works that queue while you sleep, and refuses to open anything the quality gate does not pass."

0:20-0:50 Tirion builds. Screen: a terminal, `tirion --prompt` on the crew's own repository, then the
diff it wrote and the commit.
"Built with Tirion, Sonar's coding agent. Every pull request the crew opens is Tirion's work: the crew
hands it one issue, Tirion writes the diff in its own worktree. The parts of this repository Tirion
did not write are listed in the README."

0:50-1:30 The crew works. Screen: the first cycle of run 27 in the repository log, scrolled slowly so
the timestamps read.
"Omega runs the crew. Triage reads the issues and keeps only the rules on the allowlist: this cycle
collected 11 open issues and picked 1. The fixer hands it to Tirion - 'tirion completed/success' at
12:56:14 - commits it on its own branch, and the verifier runs the checks in that worktree: 'checks
green, output in runs/checks-AaKMZBZaS6vKHFKCUhNI.log'. That log is in the repository, with the test
output in it."

1:30-2:10 Pull the plug. Screen: `npm run demo:crash`, then the same command again, with the log
between them.
"Kill it in the middle of a fix. Start it again. It picks up from its last saved step instead of
starting over, and the steps that must not happen twice - pushing, opening the pull request - are not
replayed."

2:10-2:40 The gate decides. Screen: pull request #24, opened as a draft, SonarQube's bot commenting
"Quality Gate passed" on it, then the crew marking it ready for review. Cut to #19 and #20, closed
with "gate ERROR" on the night before.
"Nothing is marked ready until SonarQube passes it on that branch. This cycle: 'gate OK for head
009c5e0c', then the pull request goes up. On the night before, both fixes came back ERROR and both
pull requests were closed with that result. A night that fixed nothing is a result, not something to
hide."

2:40-3:00 The morning. Screen: `runs/report-2026-12-20-run-50627913765.md`, then the run page showing the two job
windows and the state branch holding the night's log.
"In the morning you get a report: what it fixed, what it refused to touch and why, and what needs you.
The log of the night is in the repository, on the state branch, committed as the night ran."
