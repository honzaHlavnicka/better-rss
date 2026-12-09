#!/bin/sh
set -e

if [ "${SKIP_DB_INIT:-false}" != "true" ]; then
  node scripts/docker-init.cjs
fi

exec node server.js
