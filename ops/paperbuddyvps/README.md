# PaperBuddy VPS media bridge

The public media path is always:

```text
https://paperbuddy.zylino.workers.dev/vps/media/<file-id>
```

New files are stored in separate folders:

```text
/srv/paperbuddy/images/   JPG, PNG, WebP
/srv/paperbuddy/pdf/      PDF documents
/srv/paperbuddy/docs/     DOCX documents
```

The service still reads older files from the root, so links created before
the folder split keep working.

This is stable even when the VPS Cloudflare quick tunnel restarts. The VPS
registers its current tunnel URL into D1 (`app_settings.media_url`), and the
Worker uses that registered URL for:

- `/api/upload`
- `/api/media/<id>` (internal chat display)
- `/vps/media/<id>` (public/share image link)
- vision requests in `/api/chat2/<chat>/message`

## Services

| Unit | Purpose |
|---|---|
| `paperbuddyvps-media.service` | Python media store on `127.0.0.1:8790` |
| `paperbuddyvps-tunnel.service` | Cloudflare quick tunnel to the media store |
| `paperbuddyvps-register.service` | Registers the current tunnel URL with the Worker |
| `paperbuddyvps-register.timer` | Runs the registration every 30 seconds |

## Setup

1. Enable the Worker secret:

```bash
npx wrangler secret put VPS_TOKEN
```

2. Copy the unit files and `register_tunnel.sh` to the VPS. The script reads
   `PB_REGISTER_URL` and `PB_VPS_TOKEN` from `/etc/paperbuddy/media.env`.

3. Install the units:

```bash
sudo cp paperbuddyvps-*.service paperbuddyvps-register.timer /etc/systemd/system/
sudo cp register_tunnel.sh /srv/paperbuddy/
sudo systemctl daemon-reload
sudo systemctl enable --now paperbuddyvps-media.service paperbuddyvps-tunnel.service
sudo systemctl enable --now paperbuddyvps-register.timer
```

4. Verify:

```bash
curl -H "x-vps-token: $PB_VPS_TOKEN" \
  https://paperbuddy.zylino.workers.dev/api/vps/status
```

If the tunnel URL changes, the timer updates D1 automatically. No manual
`MEDIA_URL` update is needed.
