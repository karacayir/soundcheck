#!/usr/bin/env bash
# Loads a backup into a database that has the tables but nothing in them. All of
# it goes in or none of it does. Without a connection string that is the local
# database (`npx supabase db start`), which is where to look something up.
#
#   BACKUP_PASSWORD=... scripts/restore.sh <file.sql.gz.gpg> [connection string]
set -euo pipefail
here=$(dirname "$0")
file=${1:?backup file}
export PGURL=${2:-postgresql://postgres:postgres@127.0.0.1:15432/postgres}

# Read to the end before any of it is loaded, so that a damaged file cannot
# leave half of itself behind.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
"$here/decrypt.sh" "$file" >"$work/backup.sql"

{
  # Load rows as they were: no triggers, no order to respect.
  echo 'set session_replication_role = replica;'
  cat "$work/backup.sql"
} | docker run --rm -i --network host -e PGURL postgres:17-alpine sh -c '
  psql "$PGURL" --no-psqlrc --quiet --single-transaction -v ON_ERROR_STOP=1 -v VERBOSITY=terse >/dev/null'
echo "Restored $file"
