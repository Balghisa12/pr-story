#!/bin/sh
# SessionStart bootstrap: install the plugin's Node RUNTIME deps once into the persistent data
# dir, then symlink them into the plugin root so the MCP server and the skill's `node …` scripts
# resolve them with no NODE_PATH juggling. Idempotent — a no-op once installed and unchanged.
#
# Args (passed via Claude Code substitution, so we don't rely on them being env vars):
#   $1 = CLAUDE_PLUGIN_ROOT  (the installed plugin copy; may be re-copied on update)
#   $2 = CLAUDE_PLUGIN_DATA  (persistent, survives updates)
ROOT="$1"
DATA="$2"
[ -n "$ROOT" ] || exit 0
[ -n "$DATA" ] || DATA="$ROOT/.deps"   # fallback if the data dir wasn't provided
mkdir -p "$DATA" 2>/dev/null || true

# (Re)install only when the manifest is missing or changed (first run / after a plugin update).
if ! diff -q "$ROOT/package.json" "$DATA/package.json" >/dev/null 2>&1; then
  cp "$ROOT/package.json" "$DATA/package.json" 2>/dev/null
  if ! ( cd "$DATA" && npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1 ); then
    rm -f "$DATA/package.json"   # failed (offline / no npm) → retry next session
  fi
fi

# Link deps into the plugin root every session (cheap; recreated after an update re-copies ROOT).
if [ -d "$DATA/node_modules" ]; then
  ln -sfn "$DATA/node_modules" "$ROOT/node_modules" 2>/dev/null || true
fi
exit 0
