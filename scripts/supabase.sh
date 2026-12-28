#!/usr/bin/env bash
# The Supabase CLI at the version package.json pins, installed or not: deploy
# jobs run this without an npm install.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
version=$(node -p 'require(process.argv[1]).devDependencies.supabase' "$root/package.json")
exec npx --yes "supabase@$version" "$@"
