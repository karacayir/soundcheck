#!/usr/bin/env bash
# Prints everything people have put into a database, as SQL: the band's tables
# and the accounts that go with them. Not the tables themselves, which come from
# supabase/migrations, and not who is signed in where.
#
#   scripts/dump.sh <connection string>
set -euo pipefail
export PGURL=${1:?connection string}
# --network host lets it reach a local database as well.
docker run --rm --network host -e PGURL postgres:17-alpine sh -c '
  pg_dump "$PGURL" --data-only --no-owner --table "public.*" --table auth.users --table auth.identities'
