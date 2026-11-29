#!/bin/sh
# Starts Tailscale (userspace networking), forwards tailnet TCP 8765 to the loopback-only
# levels API, runs the health gate, then runs the API in the foreground.
set -eu

SOCKET=/tmp/tailscaled.sock
API_PORT="${RS_LEVELS_PORT:-8765}"

mkdir -p "$TS_STATE_DIR" "$RS_LEVELS_DATA_DIR"

if [ ! -f "$TS_STATE_DIR/tailscaled.state" ] && [ -z "${TS_AUTHKEY:-}" ]; then
  echo "Tailscale has no saved state and TS_AUTHKEY is not set; cannot join the tailnet." >&2
  exit 1
fi

tailscaled \
  --tun=userspace-networking \
  --statedir="$TS_STATE_DIR" \
  --socket="$SOCKET" &

i=0
until tailscale --socket="$SOCKET" status --json >/dev/null 2>&1 || [ "$i" -ge 30 ]; do
  i=$((i + 1))
  sleep 1
done

if [ -n "${TS_AUTHKEY:-}" ]; then
  tailscale --socket="$SOCKET" up --auth-key="$TS_AUTHKEY" --hostname="$TS_HOSTNAME"
else
  tailscale --socket="$SOCKET" up --hostname="$TS_HOSTNAME"
fi
unset TS_AUTHKEY

tailscale --socket="$SOCKET" serve --bg --tcp="$API_PORT" "tcp://127.0.0.1:$API_PORT"
echo "Tailnet API: http://$TS_HOSTNAME:$API_PORT"

node /app/deploy/clank/health-gate.mjs &

exec node /app/apps/local-service/src/cli.js
