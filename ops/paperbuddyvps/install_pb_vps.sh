#!/usr/bin/env bash
set -euo pipefail

TOKEN="$(cat /tmp/pb_vps_token.txt)"

install -d -m 755 /etc/paperbuddy
cp /tmp/pb_vps_upload/paperbuddyvps-media.service /etc/systemd/system/
cp /tmp/pb_vps_upload/paperbuddyvps-tunnel.service /etc/systemd/system/
cp /tmp/pb_vps_upload/paperbuddyvps-register.service /etc/systemd/system/
cp /tmp/pb_vps_upload/paperbuddyvps-register.timer /etc/systemd/system/
install -m 755 -o ubuntu -g ubuntu /tmp/pb_vps_upload/register_tunnel.sh /srv/paperbuddy/register_tunnel.sh

touch /etc/paperbuddy/media.env
grep -v '^PB_VPS_TOKEN=' /etc/paperbuddy/media.env | grep -v '^PB_REGISTER_URL=' > /tmp/media.env.new || true
printf 'PB_VPS_TOKEN=%s\n' "$TOKEN" >> /tmp/media.env.new
printf 'PB_REGISTER_URL=%s\n' 'https://paperbuddy.zylino.workers.dev/api/vps/register' >> /tmp/media.env.new
install -m 600 -o root -g root /tmp/media.env.new /etc/paperbuddy/media.env
rm -f /tmp/media.env.new /tmp/pb_vps_token.txt

systemctl daemon-reload
systemctl disable --now pb-tunnel.service paperbuddy-media.service 2>/dev/null || true
systemctl enable --now paperbuddyvps-media.service
sleep 1
systemctl enable --now paperbuddyvps-tunnel.service

url=""
for i in $(seq 1 30); do
  url=$(journalctl -u paperbuddyvps-tunnel.service --no-pager -n 120 2>/dev/null | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1 || true)
  [ -n "$url" ] && break
  sleep 2
done
echo "tunnel_url_found=${url:+yes}"

systemctl enable --now paperbuddyvps-register.timer
systemctl start paperbuddyvps-register.service
sleep 2

systemctl is-active paperbuddyvps-media.service
systemctl is-active paperbuddyvps-tunnel.service
systemctl is-active paperbuddyvps-register.timer
curl -s http://127.0.0.1:8790/health
echo
