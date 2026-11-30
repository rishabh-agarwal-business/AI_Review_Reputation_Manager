#!/bin/sh
set -e
# One-off commands (e.g. an ECS run-task override): node dist/scripts/grant-admin.js you@example.com
if [ "$#" -gt 0 ]; then
  exec "$@"
fi
# Migrations are advisory-locked, so concurrently starting tasks are safe.
if [ "$RUN_MIGRATIONS" = "true" ]; then
  node dist/db/migrate.js
fi
exec node dist/main.js
