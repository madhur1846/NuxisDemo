#!/bin/bash
# Double-click this file to start the demo.
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
if ! command -v node >/dev/null; then
  echo "Node.js is missing. Install the LTS version from https://nodejs.org, then double-click this file again."
  read -r -p "Press Return to close."; exit 1
fi
node scripts/start.mjs || read -r -p "Press Return to close."
