#!/bin/sh
# Runs Prism and starts it again if it stops; used by the LaunchAgent (install.sh).
cd "$(dirname "$0")/../.." || exit 1
TRUST_PROXY=cloudflare ADMIN_TOKEN="$(cat .cache/admin_token)"
set -a; [ -f .cache/env ] && . ./.cache/env; set +a
export TRUST_PROXY ADMIN_TOKEN
while true; do node server/index.mjs >> /tmp/prism-server.log 2>&1; sleep 3; done
