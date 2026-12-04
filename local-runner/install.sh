#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is required. Install Node.js from https://nodejs.org/" >&2
  exit 1
fi

if [ ! -f "dist/install.cjs" ] || [ ! -f "dist/index.cjs" ]; then
  echo "Building local-runner..."
  npm install
  npm run build
fi

node dist/install.cjs "$@"
