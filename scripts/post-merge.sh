#!/bin/bash
set -e
pnpm install --frozen-lockfile
psql "$DATABASE_URL" -c "CREATE EXTENSION IF NOT EXISTS vector;" 2>/dev/null || true
pnpm --filter db push
