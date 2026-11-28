#!/usr/bin/env bash
# Copy the search code Historias shares with this repo into sim-blog.
#
#   bash scripts/search/copy-to-historias.sh [path-to-sim-blog]
#
# This repo is the source of truth: edit here, run this, commit in both repos.
# Each copy gets a header naming its source, and its imports are rewritten to
# the Historias layout (lib/search-shared/, scripts/search-cf/).
set -euo pipefail
SRC="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="${1:-$HOME/websites/historias.misionessim.org}"
[ -f "$DEST/package.json" ] || { echo "not a repo: $DEST" >&2; exit 1; }

copy() { # <source path relative to SRC> <dest path relative to DEST>
  mkdir -p "$(dirname "$DEST/$2")"
  {
    echo "// COPIED from misionessim-new/$1 by scripts/search/copy-to-historias.sh."
    echo "// Do not edit here: change the original, re-run the script, commit both repos."
    echo
    sed -e 's#\.\./\.\./search-worker/shared/#../../lib/search-shared/#g' "$SRC/$1"
  } > "$DEST/$2"
  echo "  $2"
}

for f in normalize stopwords-es language sections chunk hash index-format query keyword-index; do
  copy "search-worker/shared/$f.ts" "lib/search-shared/$f.ts"
done
for f in workers-ai r2 publish-index; do
  copy "scripts/search/$f.ts" "scripts/search-cf/$f.ts"
done
