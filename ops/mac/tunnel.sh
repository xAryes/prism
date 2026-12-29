#!/bin/sh
# Keeps a free Cloudflare quick tunnel to Prism (localhost:3800) alive: restarts it when Cloudflare drops it
# ("Tunnel not found") or the process dies. The current public address is written to .cache/public_url.
cd "$(dirname "$0")/../.." || exit 1
while true; do
  : > /tmp/cloudflared.log
  cloudflared tunnel --no-autoupdate --url http://localhost:3800 >> /tmp/cloudflared.log 2>&1 &
  PID=$!
  for i in $(seq 1 30); do sleep 2; U=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' /tmp/cloudflared.log | grep -v '//api\.' | head -1); [ -n "$U" ] && break; done
  if [ -z "$U" ]; then kill $PID 2>/dev/null; sleep 30; continue; fi   # no address (Cloudflare busy): try again shortly
  echo "$U" > .cache/public_url
  # health: the process is alive and the public address answers; check every minute
  fails=0
  while kill -0 $PID 2>/dev/null; do
    sleep 60
    code=$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$U/" || echo 000)
    if [ "$code" = "200" ]; then fails=0; else fails=$((fails+1)); fi
    [ $fails -ge 3 ] && break
  done
  kill $PID 2>/dev/null; sleep 3
done
