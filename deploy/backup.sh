#!/bin/sh
# Writes a checked database backup once a day and removes old ones. Set BACKUP_ONCE=1 to run a single time.
set -u
umask 077
dir="${BACKUP_DIR:-/backups}"
keep="${BACKUP_KEEP_DAYS:-14}"
mkdir -p "$dir"

backup() {
	file="$dir/hexhold-$(date -u +%Y%m%d-%H%M%S).dump"
	# Written under a temporary name, so a half-finished file is never mistaken for a backup.
	if pg_dump --format=custom --file="$file.part" && pg_restore --list "$file.part" >/dev/null; then
		mv "$file.part" "$file"
		echo "backup written: $file"
		# Old copies are removed only after a new one has succeeded.
		# The copies a restore takes of itself are cleared on the same schedule, as the privacy notice promises.
		find "$dir" \( -name 'hexhold-*.dump' -o -name 'before-restore-*.dump' \) -type f -mtime "+$keep" \
			-exec rm -f {} +
	else
		rm -f "$file.part"
		echo "backup FAILED" >&2
		return 1
	fi
}

if [ "${BACKUP_ONCE:-0}" = 1 ]; then
	backup
	exit $?
fi

while true; do
	if backup; then sleep 86400; else sleep 3600; fi
done
