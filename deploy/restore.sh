#!/bin/sh
# Puts a database backup back. Run it in the folder that holds compose.yml (on the server, /opt/hexhold).
#   ./restore.sh backups/hexhold-20260101-000000.dump
# COMPOSE can name another set of compose files, as the practice run on your own computer does.
set -eu
file="${1:-}"
[ -f "$file" ] || { echo "Give the path of a backup file. Newest first:" >&2; ls -1t backups/*.dump 2>/dev/null | head >&2; exit 1; }
compose="${COMPOSE:-docker compose --env-file .env -f compose.yml}"

if [ "${YES:-}" != 1 ]; then
  printf 'This replaces the whole database with %s. Type "restore" to go on: ' "$file"
  read -r answer
  [ "$answer" = restore ] || { echo "Nothing was changed."; exit 1; }
fi

echo "== Checking the backup can be read"
$compose exec -T postgres pg_restore --list < "$file" >/dev/null

# Accounts erased since the backup would come back, so they are listed before the app stops.
echo "== Accounts erased lately (erase again any erased after this backup was made):"
$compose logs --no-log-prefix app 2>/dev/null | grep '"account erased"' | tail -100 || echo "(none in the logs)"

echo "== Stopping the app"
$compose stop app backup

echo "== Saving the database as it is now, in case this restore is the mistake"
safety="$(dirname "$file")/before-restore-$(date -u +%Y%m%d-%H%M%S).dump"
$compose exec -T postgres pg_dump -U hexhold --format=custom hexhold > "$safety"
echo "saved: $safety"

echo "== Restoring"
$compose exec -T postgres dropdb -U hexhold --force hexhold
$compose exec -T postgres createdb -U hexhold hexhold
# All or nothing: a restore that fails part way leaves an empty database and says so.
$compose exec -T postgres pg_restore -U hexhold -d hexhold --exit-on-error --single-transaction < "$file"

echo "== Starting again"
$compose up -d --wait app backup
echo "Restored. Now delete again any account that was deleted after this backup was made (see docs/OPERATIONS.md)."
