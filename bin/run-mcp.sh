#!/usr/bin/env bash
# Portable Node launcher for GUI-spawned MCP processes on macOS / Linux
set -e
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  for candidate in "$HOME"/.nvm/versions/node/*/bin/node; do
    if [ -x "$candidate" ]; then
      exec "$candidate" "$(dirname "$0")/finder-mcp.mjs" "$@"
    fi
  done
  echo "Error: Node.js (>=18) is required to run finder-explorer MCP server." >&2
  exit 1
fi
exec node "$(dirname "$0")/finder-mcp.mjs" "$@"
