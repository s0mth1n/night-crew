#!/bin/sh
# The one Tirion session this repository records for the demo video.
# It is the same invocation the night crew uses (src/crew.mjs), with the same
# provider profile and model, run against the repository itself.
set -x
tirion --prompt "$(cat .github/capture-task.txt)" \
  --mode build \
  --access workspace \
  --prompt-permission-mode fail-on-ask \
  --build-provider-profile google \
  --build-base-model gemini-3.5-flash-lite \
  --max-output-tokens 8192 \
  --result-file capture/tirion-result.json
