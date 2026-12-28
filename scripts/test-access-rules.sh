#!/usr/bin/env bash
# Who can see and change what, checked on the local database or, with
# --remote=<ref>, on a real one. The SQL always ends in an error so that nothing
# it creates is kept; which error says whether it passed.
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(scripts/supabase.sh db query --yes --file supabase/tests/access_rules.sql "$@" 2>&1) || true
if grep -q 'ALL ACCESS RULES HOLD' <<<"$out"; then
  echo "All access rules hold."
else
  echo "$out" >&2
  exit 1
fi
