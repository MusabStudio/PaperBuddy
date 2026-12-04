#!/usr/bin/env bash
set -euo pipefail

mkdir -p /srv/paperbuddy /etc/paperbuddy
mv /tmp/media_service.py /srv/paperbuddy/media_service.py
chown -R ubuntu:ubuntu /srv/paperbuddy

TOK=$(python3 -c "import secrets;print(secrets.token_hex(24))")
cat > /etc/paperbuddy/media.env <<EOF
PB_MEDIA_TOKEN=$TOK
PB_MEDIA_ROOT=/srv/paperbuddy
PB_MEDIA_PORT=8790
EOF
chmod 600 /etc/paperbuddy/media.env

cat > /etc/systemd/system/paperbuddy-media.service <<'EOF'
[Unit]
Description=PaperBuddy media store
After=network.target

[Service]
Type=simple
User=ubuntu
Group=ubuntu
EnvironmentFile=/etc/paperbuddy/media.env
ExecStart=/usr/bin/python3 /srv/paperbuddy/media_service.py
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now paperbuddy-media.service
sleep 1
curl -s http://127.0.0.1:8790/health
echo
echo "TOKEN=$TOK"
