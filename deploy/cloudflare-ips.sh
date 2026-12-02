#!/usr/bin/env bash
# Lets only Cloudflare's addresses reach port 443 on the server. Cloudflare changes its list rarely;
# run this again after any change to the list, or whenever aws-setup.sh runs.
#   ./deploy/cloudflare-ips.sh <security-group-id> [region]
set -euo pipefail
group="${1:?Give the firewall id (aws-setup.sh runs this for you)}"
region="${2:-${AWS_REGION:-ap-south-1}}"
wanted="$(curl -fsS --max-time 20 https://www.cloudflare.com/ips-v4 | tr -d '\r' | grep -E '^[0-9.]+/[0-9]+$' | sort -u)"
[ "$(printf '%s\n' "$wanted" | wc -l)" -ge 10 ] || { echo "Cloudflare's address list looks wrong; nothing changed." >&2; exit 1; }
have="$(aws ec2 describe-security-groups --region "$region" --group-ids "$group" \
  --query "SecurityGroups[0].IpPermissions[?FromPort==\`443\`].IpRanges[].CidrIp" --output text | tr '\t' '\n' | sort -u)"
added=0
removed=0
for cidr in $wanted; do
  if ! printf '%s\n' "$have" | grep -qx "$cidr"; then
    aws ec2 authorize-security-group-ingress --region "$region" --group-id "$group" --protocol tcp --port 443 --cidr "$cidr" >/dev/null
    added=$((added + 1))
  fi
done
for cidr in $have; do
  [ -z "$cidr" ] && continue
  if ! printf '%s\n' "$wanted" | grep -qx "$cidr"; then
    aws ec2 revoke-security-group-ingress --region "$region" --group-id "$group" --protocol tcp --port 443 --cidr "$cidr" >/dev/null
    removed=$((removed + 1))
  fi
done
echo "Port 443 is open to Cloudflare only: $(printf '%s\n' "$wanted" | wc -l) ranges ($added added, $removed removed)."
