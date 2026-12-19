#!/usr/bin/env bash
# Run ON the EC2 after the security group allows inbound 80 and 443 from anywhere.
# Gets a Let's Encrypt cert for <ip-with-dashes>.sslip.io and switches nginx to HTTPS.
# Usage: enable_tls.sh [email]   (no email -> registers without one; you just won't get expiry mails)
set -euo pipefail
EMAIL="${1:-}"
# Domain: DOMAIN env var, else <public-ip-with-dashes>.sslip.io
if [ -n "${DOMAIN:-}" ]; then HOST="$DOMAIN"; else
  IP="$(curl -s https://checkip.amazonaws.com)"; HOST="${IP//./-}.sslip.io"; fi
[ -d /opt/certbot ] || { sudo python3 -m venv /opt/certbot && sudo /opt/certbot/bin/pip install -q certbot certbot-nginx; }
if [ -n "$EMAIL" ]; then CONTACT=(-m "$EMAIL"); else CONTACT=(--register-unsafely-without-email); fi
sudo /opt/certbot/bin/certbot --nginx -n --agree-tos "${CONTACT[@]}" -d "$HOST" --redirect
# renewal via a systemd timer (Amazon Linux 2023 ships without cron)
sudo tee /etc/systemd/system/certbot-renew.service >/dev/null <<'UNIT'
[Unit]
Description=Renew Let's Encrypt certificates
[Service]
Type=oneshot
ExecStart=/opt/certbot/bin/certbot renew -q --deploy-hook "systemctl reload nginx"
UNIT
sudo tee /etc/systemd/system/certbot-renew.timer >/dev/null <<'UNIT'
[Unit]
Description=Twice-daily certbot renewal check
[Timer]
OnCalendar=*-*-* 03,15:00:00
RandomizedDelaySec=1h
Persistent=true
[Install]
WantedBy=timers.target
UNIT
sudo systemctl daemon-reload && sudo systemctl enable -q --now certbot-renew.timer
echo "TLS on: https://$HOST"
