#!/usr/bin/env bash
# Creates deploy/production.env and makes every secret. Values already there are never changed.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
file=production.env
[ -f "$file" ] || { cp production.env.example "$file"; echo "Created deploy/$file"; }
chmod 600 "$file"
command -v openssl >/dev/null || { echo "openssl is needed" >&2; exit 1; }
for name in JWT_SECRET POSTGRES_PASSWORD METRICS_TOKEN OPS_TOKEN ORIGIN_SECRET; do
  if grep -q "^$name=$" "$file"; then
    value="$(openssl rand -hex 32)"
    sed "s/^$name=\$/$name=$value/" "$file" > "$file.new" && mv "$file.new" "$file"
    echo "Made $name"
  elif ! grep -q "^$name=" "$file"; then
    echo "$name=$(openssl rand -hex 32)" >> "$file"
    echo "Added $name"
  fi
done
chmod 600 "$file"
echo
echo "Now fill in OPERATOR_NAME and CF_API_TOKEN in deploy/$file (CONTACT_EMAIL is optional)."
echo "Keep a copy of that file in a password manager: without JWT_SECRET and POSTGRES_PASSWORD you cannot rebuild the server."
