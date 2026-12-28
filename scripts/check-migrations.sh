#!/usr/bin/env bash
# A migration that is on main has run on the live database, so changing the
# file changes nothing there. New ones have to come after it, or they would run
# in a different order on a fresh database than they did on the live one.
#
#   scripts/check-migrations.sh [what to compare with, default origin/main]
set -euo pipefail
cd "$(dirname "$0")/.."
base=${1:-origin/main}
bad=0

latest=$(git ls-tree --name-only "$base" supabase/migrations/ | sort | tail -1)
while IFS=$'\t' read -r status file; do
  if [ "$status" != A ]; then
    echo "$file has already been applied. Put the change in a new migration." >&2
    bad=1
  elif [[ ! "$file" > "$latest" ]]; then
    echo "$file has to be dated after $(basename "$latest")." >&2
    bad=1
  fi
done < <(git diff --no-renames --name-status "$(git merge-base "$base" HEAD)" -- supabase/migrations)
[ "$bad" = 0 ] && echo "Migrations are in order."
exit "$bad"
