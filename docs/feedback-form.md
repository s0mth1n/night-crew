# Feedback for Sonar and Future AGI

## Tirion
- Installed cleanly on Linux from install.sh, no root. In CI we pin it to a commit and check the sha256 before it runs, which is the one thing a downloaded installer needs. Headless `tirion --prompt --mode build --access workspace` is exactly the interface an orchestrator needs.
- It read the issue, the file and the rule and produced the smallest correct change in each session we ran, in seconds, on gemini-3.5-flash-lite.
- Session ids and per-session logs made it possible to show a judge which change came from which session.
- The `--result-file` aggregate is what made this scriptable: we read `outcome.status`, `exit_classification` and `incomplete.had_tool_successes` instead of guessing from an exit code, so a lost connection and a budget cap are handled differently. One gap: the aggregate does not list the changed files, so we still read the worktree with git to see what a session touched. A `files_changed` list in the same JSON would close it.
- Question: what is the recommended change-level check for a free public project? The quality gate we read is a project gate on a branch, not a per-change one. Something like Vortex, available without an enterprise plan, would let a free project hold each change to that bar before it merges.

## Omega
- The workflow engine is genuinely durable: checkpoints plus the tool journal, and the journal's refusal to re-run a started-but-unfinished call is the right default.
- Bug: 1.5.0 sends `prompt_cache_key` on chat-completions requests, and Gemini's OpenAI-compatible endpoint rejects unknown fields with a 400. We had to put a 54-line shim in front of it.
- Rough edge: the native Google provider sends the same field, so there is no path to Gemini without the shim.
- Rough edge: `omega provider add --openai-compatible` with `--discover` registers model ids with a `models/` prefix, which the API then rejects.
- The crash-safe workflow and nightly-scheduled-agent recipes were the most useful pages in the docs; the subagent supervisor API was the hardest to adopt, because it needs a Sandbox object the docs do not show how to build outside the CLI.
