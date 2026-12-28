#!/usr/bin/env bash
# Saves an encrypted copy of a database's contents.
#
#   SUPABASE_DB_PASSWORD=... BACKUP_PASSWORD=... scripts/backup.sh dev|prod <file.sql.gz.gpg>
set -euo pipefail
cd "$(dirname "$0")/.."
file=${2:?file to write}

# The files are kept where anybody can download them, and can be guessed at for
# as long as somebody likes.
if [ "${#BACKUP_PASSWORD}" -lt 24 ]; then
  echo "BACKUP_PASSWORD is missing or shorter than 24 characters. See docs/DATABASE.md, Passwords." >&2
  exit 1
fi

url=$(scripts/database-url.sh "${1:-}")
scripts/dump.sh "$url" | gzip -9 |
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
    --symmetric --cipher-algo AES256 --s2k-digest-algo SHA512 --s2k-count 65011712 \
    --output "$file" 3<<<"$BACKUP_PASSWORD"
echo "Saved $file ($(wc -c <"$file") bytes)"
