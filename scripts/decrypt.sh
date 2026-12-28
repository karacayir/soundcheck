#!/usr/bin/env bash
# Prints the SQL inside a backup.
#
#   BACKUP_PASSWORD=... scripts/decrypt.sh <file.sql.gz.gpg>
set -euo pipefail
gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "${1:?backup file}" 3<<<"$BACKUP_PASSWORD" | gunzip
