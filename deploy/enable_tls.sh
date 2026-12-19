#!/usr/bin/env bash
# Run ON the EC2 after the security group allows inbound 80 and 443 from anywhere.
# Gets a Let's Encrypt cert for <ip-with-dashes>.sslip.io and switches nginx to HTTPS.
set -euo pipefail
EMAIL="${1:?usage: enable_tls.sh you@example.com}"
IP="$(curl -s http://169.254.169.254/latest/meta-data/public-ipv4 || true)"
[ -n "$IP" ] || IP="$(curl -s https://checkip.amazonaws.com)"
HOST="${IP//./-}.sslip.io"
[ -d /opt/certbot ] || { sudo python3 -m venv /opt/certbot && sudo /opt/certbot/bin/pip install -q certbot certbot-nginx; }
sudo /opt/certbot/bin/certbot --nginx -n --agree-tos -m "$EMAIL" -d "$HOST" --redirect
echo "0 3 * * * root /opt/certbot/bin/certbot renew -q && systemctl reload nginx" | sudo tee /etc/cron.d/certbot >/dev/null
echo "TLS on: https://$HOST"
