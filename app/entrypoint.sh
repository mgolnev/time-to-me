#!/bin/sh
set -eu
: "${DATA_DIR:=/data/time-to-me}"
export DATA_DIR
mkdir -p "$DATA_DIR"
if [ "$(id -u)" = 0 ]; then
  chown node:node "$DATA_DIR"
  exec su-exec node "$@"
fi
exec "$@"
