#!/bin/sh
set -e
# Migrations are advisory-locked, so concurrently starting tasks are safe.
if [ "$RUN_MIGRATIONS" = "true" ]; then
  node dist/db/migrate.js
fi
exec node dist/main.js
