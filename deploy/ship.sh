#!/usr/bin/env bash
# Builds Hexhold and puts it live. Run from your computer.
#   ./deploy/ship.sh                 everything: app, map to the server, map to Cloudflare R2
#   ./deploy/ship.sh --app-only      a code update, leaving the map as it is
set -euo pipefail
cd "$(dirname "$0")/.."

env_file=deploy/production.env
[ -f "$env_file" ] || { echo "Create $env_file from deploy/production.env.example first." >&2; exit 1; }
set -a
# shellcheck disable=SC1090
. "$env_file"
set +a

app_only=0
[ "${1:-}" = "--app-only" ] && app_only=1

need() { for name in "$@"; do [ -n "${!name:-}" ] || { echo "Set $name in $env_file" >&2; exit 1; }; done; }
# The privacy notice must say who runs the site, so a release without a name is refused.
need SERVER SSH_KEY DOMAIN TUNNEL_TOKEN JWT_SECRET POSTGRES_PASSWORD OPS_TOKEN OPERATOR_NAME
[ "${#JWT_SECRET}" -ge 32 ] || { echo "JWT_SECRET must be at least 32 characters." >&2; exit 1; }
command -v docker >/dev/null || { echo "Docker is not installed." >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker is not running. Start Docker Desktop and try again." >&2; exit 1; }
[ -f apps/web/public/world/index.json ] || { echo "The map is not built. Run: pnpm world" >&2; exit 1; }

key="${SSH_KEY/#\~/$HOME}"
remote() { ssh -i "$key" -o StrictHostKeyChecking=accept-new "$SERVER" "$@"; }
copy() { rsync -az -e "ssh -i '$key' -o StrictHostKeyChecking=accept-new" "$@"; }

world_url=""
if [ -n "${MAP_DOMAIN:-}" ]; then
  need R2_ACCOUNT_ID R2_BUCKET R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY
  command -v aws >/dev/null || { echo "Install the AWS CLI first (brew install awscli)." >&2; exit 1; }
  world_url="https://$MAP_DOMAIN"
fi

echo "== Waiting for the server to finish setting itself up"
remote 'cloud-init status --wait >/dev/null 2>&1 || true; test -f /opt/hexhold/.ready'

version="$(date -u +%Y%m%d-%H%M%S)"
platform="${PLATFORM:-linux/arm64}"
echo "== Building the app image ($version) for $platform"
docker build --platform "$platform" --build-arg "VITE_WORLD_URL=$world_url" \
  --build-arg "VITE_OPERATOR_NAME=$OPERATOR_NAME" --build-arg "VITE_CONTACT_EMAIL=${CONTACT_EMAIL:-}" \
  -t "hexhold:$version" .

echo "== Sending the image to the server"
docker save "hexhold:$version" | gzip | remote 'gunzip | docker load'

if [ "$app_only" = 0 ]; then
  echo "== Sending the game's copy of the map to the server"
  copy --delete --include='index.json' --include='regions.json' --include='overview/***' --include='detail/***' \
    --exclude='*' apps/web/public/world/ "$SERVER:/opt/hexhold/world/"

  if [ -n "$world_url" ]; then
    # Compared by size and age, so a rebuilt map is uploaded again even where sizes happen to match.
    echo "== Uploading the map to Cloudflare R2"
    AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto \
      aws s3 sync apps/web/public/world "s3://$R2_BUCKET" \
        --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com" \
        --exclude '*.br' --exclude '*-summary.json' --exclude '.DS_Store' \
        --cache-control 'public, max-age=604800' --only-show-errors
  fi
fi

echo "== Writing the server's settings"
profiles="tunnel"
[ -n "${BACKUP_BUCKET:-}" ] && profiles="tunnel,s3"
previous="$(remote "grep -s '^APP_VERSION=' /opt/hexhold/.env | cut -d= -f2" || true)"
{
  echo "COMPOSE_PROFILES=$profiles"
  echo "APP_VERSION=$version"
  echo "PREVIOUS_VERSION=$previous"
  echo "ALLOWED_ORIGINS=https://$DOMAIN"
  echo "WORLD_PUBLIC_URL=$world_url"
  echo "WORLD_PATH=/opt/hexhold/world"
  for name in JWT_SECRET POSTGRES_PASSWORD METRICS_TOKEN OPS_TOKEN TUNNEL_TOKEN TURNSTILE_SITE_KEY TURNSTILE_SECRET_KEY \
    BACKUP_BUCKET SEASON_DAYS MAX_CONNECTIONS MAX_CONNECTIONS_PER_IP ACCOUNTS_PER_IP_PER_HOUR \
    API_REQUESTS_PER_IP_PER_MINUTE; do
    if [ -n "${!name:-}" ]; then echo "$name=${!name}"; fi
  done
} | remote 'umask 077 && cat > /opt/hexhold/.env'
copy deploy/compose.yml deploy/backup.sh deploy/restore.sh "$SERVER:/opt/hexhold/"

compose='cd /opt/hexhold && docker compose --env-file .env -f compose.yml'
if [ -n "$previous" ]; then
  echo "== Backing up the database before the update"
  remote "$compose run --rm -e BACKUP_ONCE=1 backup"
fi

echo "== Starting"
if ! remote "$compose up -d --wait --wait-timeout 180"; then
  echo "The new version did not become healthy. Recent logs:" >&2
  remote "$compose logs --tail 60 app" >&2
  if [ -n "$previous" ]; then
    echo "== Going back to $previous" >&2
    remote "sed -i 's/^APP_VERSION=.*/APP_VERSION=$previous/' /opt/hexhold/.env && $compose up -d --wait"
  fi
  exit 1
fi
# Keeps the three newest images, enough to roll back, without filling the disk.
remote "docker images hexhold --format '{{.Tag}}' | sort -r | tail -n +4 | xargs -r -I{} docker rmi hexhold:{}" || true

echo "== Checking https://$DOMAIN"
if curl --fail --silent --show-error --retry 10 --retry-delay 3 --retry-all-errors "https://$DOMAIN/ready"; then
  printf '\nHexhold %s is live at https://%s\n' "$version" "$DOMAIN"
else
  echo "The server is healthy but the public address does not answer yet. Check the tunnel's public hostname in Cloudflare." >&2
  exit 1
fi
