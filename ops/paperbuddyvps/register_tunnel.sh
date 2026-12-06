#!/usr/bin/env bash
set -euo pipefail

url="$(journalctl -u paperbuddyvps-tunnel.service --no-pager -n 400 2>/dev/null | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1 || true)"
[ -n "$url" ] || exit 0

state=/srv/paperbuddy/registered_media_url.txt
if [ -f "$state" ] && [ "$(cat "$state")" = "$url" ]; then
  exit 0
fi

curl -fsS -X POST "${PB_REGISTER_URL:?}" \
  -H "content-type: application/json" \
  -H "x-vps-token: ${PB_VPS_TOKEN:?}" \
  --data "{\"url\":\"$url\"}" >/dev/null

echo "$url" > "$state"
