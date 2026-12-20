# Feedback for Sonar and Future AGI

## Tirion
- Installed cleanly on Linux from install.sh, no root. In CI we pin it to a commit and check the sha256 before it runs, which is the one thing a downloaded installer needs. Headless `tirion --prompt --mode build --access workspace` is exactly the interface an orchestrator needs.
- It read the issue, the file and the rule and produced the smallest correct change every time we used it, in seconds, on gemini-3.5-flash-lite.
- Session ids and per-session logs made it possible to show a judge which change came from which session.
- Rough edge: `--prompt` has no machine-readable result file in our build, so we read the exit code and the git diff. A JSON result with the changed files and a session id would remove the guesswork.
- Vortex would have been the natural hard gate, but it needs an annual Team or Enterprise plan and CI analysis, so it cannot exist on a free project. A lighter "clean change" check for free projects would make the Tirion-plus-gate story available to everyone.

## Omega
- The workflow engine is genuinely durable: checkpoints plus the tool journal, and the journal's refusal to re-run a started-but-unfinished call is the right default.
- Bug: 1.5.0 sends `prompt_cache_key` on chat-completions requests, and Gemini's OpenAI-compatible endpoint rejects unknown fields with a 400. We had to put a 40-line shim in front of it.
- Rough edge: the native Google provider sends the same field, so there is no path to Gemini without the shim.
- Rough edge: `omega provider add --openai-compatible` with `--discover` registers model ids with a `models/` prefix, which the API then rejects.
- The crash-safe workflow and nightly-scheduled-agent recipes were the most useful pages in the docs; the subagent supervisor API was the hardest to adopt, because it needs a Sandbox object the docs do not show how to build outside the CLI.
