#!/bin/sh
# Hostitelé připojují disk pod správcem. Předáme ho uživateli node a aplikaci spustíme už bez práv správce.
set -e
export DATA_DIR="${RAILWAY_VOLUME_MOUNT_PATH:-$DATA_DIR}"
set -- node --disable-warning=ExperimentalWarning server/index.js
[ "$(id -u)" = 0 ] || exec "$@"
mkdir -p "$DATA_DIR"
chown -R node:node "$DATA_DIR"
export HOME=/home/node
exec setpriv --reuid=node --regid=node --init-groups --no-new-privs "$@"
