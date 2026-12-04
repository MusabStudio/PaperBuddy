#!/usr/bin/env bash
set -euo pipefail

cat > /etc/systemd/system/pb-tunnel.service <<'EOF'
[Unit]
Description=Cloudflare quick tunnel for PaperBuddy media
After=network.target paperbuddy-media.service

[Service]
Type=simple
User=ubuntu
ExecStart=/usr/local/bin/cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8790
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now pb-tunnel.service
sleep 8
journalctl -u pb-tunnel.service --no-pager -n 60 | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1
