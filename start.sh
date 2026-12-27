#!/usr/bin/env bash
# Start TorqueCMS for local development (example app with nodemon).
# Usage: ./start.sh
# Optional: set PORT, DB_PATH, ADMIN_EMAIL, ADMIN_PASSWORD before you run it.
# This script asks before it downloads software.
set -euo pipefail

cd "$(dirname "$0")"

# Ask a yes/no question. The default answer is no.
# Without a terminal, the answer is always no.
confirm() {
  local answer
  [ -t 0 ] || return 1
  read -r -p "$1 [y/N] " answer
  [[ "$answer" =~ ^[Yy]$ ]]
}

# Use the Node version from .nvmrc when nvm is available.
NVM_SH="${NVM_DIR:-$HOME/.nvm}/nvm.sh"
wanted="$(cat .nvmrc)"
current="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)"
# Skip nvm when the Node on PATH already has the wanted major version.
if [ "$current" != "$wanted" ] && [ -s "$NVM_SH" ]; then
  # nvm does not work with "set -eu".
  set +eu
  # shellcheck disable=SC1090
  . "$NVM_SH" --no-use
  if [ "$(nvm version "$wanted")" = "N/A" ]; then
    if confirm "Node $wanted is not installed. Download it with nvm?"; then
      nvm install "$wanted" || exit 1
    else
      echo "Node $wanted is necessary. To install it: nvm install $wanted" >&2
      exit 1
    fi
  fi
  nvm use "$wanted" >/dev/null || exit 1
  set -eu
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install Node 22 or newer." >&2
  exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "Node 22 or newer is necessary. Found $(node -v)." >&2
  exit 1
fi

# Install dependencies when they are missing, only after approval.
if [ ! -d node_modules ]; then
  if confirm "Dependencies are missing. Download them with npm ci?"; then
    npm ci
  else
    echo "Dependencies are necessary. To install them: npm ci" >&2
    exit 1
  fi
fi

# Keep local data outside the tracked files.
export NODE_ENV=development
export PORT="${PORT:-3000}"
export DB_PATH="${DB_PATH:-$PWD/.local-data/torque.db}"
mkdir -p "$(dirname "$DB_PATH")"

echo "Starting TorqueCMS on http://localhost:$PORT (DB: $DB_PATH)"
exec npm start
