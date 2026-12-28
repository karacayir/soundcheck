#!/usr/bin/env bash
# Prints the connection string for one of the two databases. The password comes
# from SUPABASE_DB_PASSWORD. This is Supabase's session pooler rather than the
# database's own address, which is IPv6 only and out of reach for GitHub.
#
#   SUPABASE_DB_PASSWORD=... scripts/database-url.sh dev|prod
set -euo pipefail

case "${1:-}" in
  dev) ref=lhqxnqdhwzqvptrsplqq ;;
  prod) ref=hrcurmnqyzwwnheapsmw ;;
  *) echo "usage: $0 dev|prod" >&2; exit 2 ;;
esac
if [ -z "${SUPABASE_DB_PASSWORD:-}" ]; then
  echo "The password of the $1 database is missing. See docs/DATABASE.md, Passwords." >&2
  exit 1
fi
password=$(node -p 'encodeURIComponent(process.env.SUPABASE_DB_PASSWORD)')
echo "postgresql://postgres.$ref:$password@aws-0-eu-west-2.pooler.supabase.com:5432/postgres?sslmode=require"
