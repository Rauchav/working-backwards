#!/usr/bin/env bash
# Applies supabase/migrations to the remote project using SUPABASE_DB_PASSWORD from .env.local.
# Usage: npm run db:push [-- --dry-run]
set -euo pipefail
set -a; source .env.local; set +a
REF=$(echo "$NEXT_PUBLIC_SUPABASE_URL" | sed -E 's#https://([^.]+)\..*#\1#')
PW=$(python3 -c 'import os,urllib.parse;print(urllib.parse.quote(os.environ["SUPABASE_DB_PASSWORD"],safe=""))')
npx supabase db push --db-url "postgresql://postgres:${PW}@db.${REF}.supabase.co:5432/postgres" --yes "$@" 2>&1 | sed "s/${PW}/***/g"
