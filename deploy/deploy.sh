#!/usr/bin/env bash
# Deploy the backend to its own EC2 (the database lives on a separate EC2, see DATABASE_URL in .env).
# Usage: [DOMAIN=api.example.com] deploy/deploy.sh ec2-user@<backend-host> [path/to/key.pem]
# Copies code, installs deps into a Python 3.12 venv, writes backend/.env (OPENAI_API_KEY, JEV_API_KEY and
# DATABASE_URL from the local .env, never printed), installs the systemd unit + nginx site, restarts, health-checks.
set -euo pipefail
HOST="${1:?usage: deploy/deploy.sh ec2-user@<backend-host> [key.pem]}"
KEY="${2:-$HOME/Downloads/onsumm-mumbai.pem}"
IP="${HOST#*@}"
PUBHOST="${DOMAIN:-${IP//./-}.sslip.io}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SSH=(ssh -i "$KEY" -o BatchMode=yes "$HOST")

"${SSH[@]}" "mkdir -p ~/dukaan/app/backend ~/dukaan/app/deploy"
rsync -az --delete -e "ssh -i $KEY -o BatchMode=yes" \
  --exclude '.venv' --exclude '__pycache__' --exclude '.env*' --exclude '.pytest_cache' \
  "$ROOT/backend/" "$HOST:dukaan/app/backend/"
rsync -az -e "ssh -i $KEY -o BatchMode=yes" "$ROOT/deploy/" "$HOST:dukaan/app/deploy/"

# Secrets: only the two API keys travel, via a 0600 temp file; values are never echoed.
TMP="$(mktemp)"; chmod 600 "$TMP"
grep -E '^(OPENAI_API_KEY|JEV_API_KEY|DATABASE_URL)=' "$ROOT/.env" > "$TMP"
grep -q '^DATABASE_URL=' "$TMP" || { echo "DATABASE_URL missing in .env" >&2; rm -f "$TMP"; exit 1; }
scp -q -i "$KEY" -o BatchMode=yes "$TMP" "$HOST:dukaan/.keys.tmp"; rm -f "$TMP"

"${SSH[@]}" PUBHOST="$PUBHOST" 'bash -s' <<'REMOTE'
set -euo pipefail
cd ~/dukaan/app/backend
sudo dnf install -y -q python3.12 nginx rsync >/dev/null
[ -d .venv ] || python3.12 -m venv .venv
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -r requirements.txt
umask 077
if [ ! -f .env ]; then
  { cat ~/dukaan/.keys.tmp
    echo "ADMIN_TOKEN=$(openssl rand -hex 16)"
    echo "APP_ENV=prod"
    echo "CORS_ORIGINS=http://localhost:5173"
    echo "LOG_LEVEL=INFO"; } > .env
else
  # refresh secrets only, keep ADMIN_TOKEN / CORS_ORIGINS
  grep -vE '^(OPENAI_API_KEY|JEV_API_KEY|DATABASE_URL)=' .env > .env.new || true
  cat ~/dukaan/.keys.tmp >> .env.new && mv .env.new .env
fi
rm -f ~/dukaan/.keys.tmp
sudo cp ../deploy/dukaan-api.service /etc/systemd/system/dukaan-api.service
# Never overwrite a site that certbot has already switched to HTTPS.
if ! sudo grep -q "managed by Certbot" /etc/nginx/conf.d/dukaan.conf 2>/dev/null; then
  sed "s/__HOST__/${PUBHOST}/" ../deploy/nginx-dukaan.conf | sudo tee /etc/nginx/conf.d/dukaan.conf >/dev/null
fi
sudo nginx -t -q
sudo systemctl daemon-reload
sudo systemctl enable -q --now nginx dukaan-api
sudo systemctl restart dukaan-api
sudo systemctl reload nginx
for i in $(seq 1 20); do curl -sf localhost:8000/healthz >/dev/null && break; sleep 1; done
echo "healthz: $(curl -s localhost:8000/healthz)"
echo "readyz:  $(curl -s localhost:8000/readyz)"
echo "via nginx: $(curl -s -H "Host: ${PUBHOST}" localhost/healthz)"
REMOTE
echo "Public host: https://$PUBHOST (run deploy/enable_tls.sh on the box once if TLS is not on yet)"
