#!/usr/bin/env bash
# Reads reports and acts on them, on the live server. Run from your computer:
#   ./deploy/ops.sh inbox
#   ./deploy/ops.sh close 3 | remove 51 | suspend HX-AAAA-BBBB reason | restore HX-AAAA-BBBB
set -euo pipefail
cd "$(dirname "$0")/.."
env_file=deploy/production.env
[ -f "$env_file" ] || { echo "Missing $env_file" >&2; exit 1; }
set -a
# shellcheck disable=SC1090
. "$env_file"
set +a
[ $# -ge 1 ] || set -- help
# Quoted so a reason with spaces or symbols reaches the server as typed, and is never run as a command.
args="$(printf ' %q' "$@")"
ssh -i "${SSH_KEY/#\~/$HOME}" "$SERVER" \
  "cd /opt/hexhold && docker compose --env-file .env -f compose.yml exec -T app node apps/server/dist/ops.js$args"
