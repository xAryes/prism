#!/bin/sh
# Keeps Prism running on a Mac: it starts at login and comes back by itself. From the checkout:
#   sh ops/mac/install.sh            the server, http://localhost:3800
#   sh ops/mac/install.sh --public   and a free Cloudflare tunnel, a public address that changes when the tunnel restarts (needs: brew install cloudflared)
#   sh ops/mac/install.sh --remove   takes both away; what Prism wrote down stays in .cache
# Settings of your own go in .cache/env, one a line (PRISM_CHAT=1), read at each start.
set -e
DIR="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$DIR"
AGENTS="$HOME/Library/LaunchAgents"
off() { launchctl unload "$AGENTS/com.prism.$1.plist" 2>/dev/null || true; }
if [ "$1" = "--remove" ]; then
  for name in server tunnel; do off $name; rm -f "$AGENTS/com.prism.$name.plist"; done
  echo "Prism no longer starts by itself."; exit 0
fi
command -v node >/dev/null || { echo "Install Node 22 or newer first."; exit 1; }
NAMES=server
if [ "$1" = "--public" ]; then
  command -v cloudflared >/dev/null || { echo "The public address needs cloudflared: brew install cloudflared"; exit 1; }
  NAMES="server tunnel"
fi
mkdir -p .cache "$AGENTS" "$HOME/.local/bin"
# the key to the figures only the owner sees (/api/clicks?token=…)
[ -s .cache/admin_token ] || (umask 077; node -e "console.log(require('crypto').randomBytes(24).toString('hex'))" > .cache/admin_token)
NODE_DIR="$(dirname "$(command -v node)")"
for name in $NAMES; do
  sed -e "s#__DIR__#$DIR#g" -e "s#__PATH__#$NODE_DIR:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin#g" "ops/mac/com.prism.$name.plist" > "$AGENTS/com.prism.$name.plist"
  off $name
  launchctl load "$AGENTS/com.prism.$name.plist"
done
# the prism command, unless another one has the name
CMD="$HOME/.local/bin/prism"
if [ ! -e "$CMD" ] || [ -L "$CMD" ]; then ln -sfn "$DIR/ops/mac/prism" "$CMD"; else echo "Another $CMD is already there: use $DIR/ops/mac/prism"; fi
echo "Prism: http://localhost:3800. Commands: $DIR/ops/mac/prism help"
