#!/usr/bin/env bash
# Proves a backup can be restored: loads it into the local database, which has
# to be fresh, and checks that dumping that again gives the same thing.
#
#   BACKUP_PASSWORD=... scripts/verify-backup.sh <file.sql.gz.gpg>
set -euo pipefail
here=$(dirname "$0")
file=${1:?backup file}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Comments name the server version, and \restrict holds a random word.
content() { grep -vE '^(--|\\(un)?restrict )'; }

"$here/restore.sh" "$file"
"$here/decrypt.sh" "$file" | content >"$work/backup"
"$here/dump.sh" postgresql://postgres:postgres@127.0.0.1:15432/postgres | content >"$work/restored"

# Says that they differ but never how: the log is public, the contents are not.
if ! cmp --silent "$work/backup" "$work/restored"; then
  echo "What came back is not what was saved." >&2
  exit 1
fi
if ! grep -q '^COPY public.songs ' "$work/backup" ||
  [ "$(sed -n '/^COPY public.songs /,/^\\\.$/p' "$work/backup" | wc -l)" -lt 3 ]; then
  echo "The backup has no songs in it." >&2
  exit 1
fi
echo "The backup restores completely."
