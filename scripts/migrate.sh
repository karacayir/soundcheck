#!/usr/bin/env bash
# Applies the migrations a database does not have yet.
#
#   SUPABASE_DB_PASSWORD=... scripts/migrate.sh dev|prod
set -euo pipefail
cd "$(dirname "$0")/.."

url=$(scripts/database-url.sh "${1:-}")

if [ "$1" = prod ]; then
  scripts/supabase.sh db push --yes --remote="$url"
  exit
fi

# Dev is shared by every open pull request, so it may already have a migration
# that only another branch knows about, which `db push` refuses. Those are
# fetched into a throwaway copy first; this branch's own are added on top.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R supabase "$work/"
scripts/supabase.sh migration fetch --yes --workdir "$work" --remote="$url"
scripts/supabase.sh db push --yes --include-all --workdir "$work" --remote="$url"
