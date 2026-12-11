#!/bin/sh
# Nächtliches Backup: konsistente SQLite-Kopie + inkrementelle Kopie der Fotos.
# Läuft im Container "backup" (siehe compose.yaml).
set -eu
KEEP_DAYS="${BACKUP_KEEP_DAYS:-30}"
AT="${BACKUP_TIME:-03:30}"

run_backup() {
	stamp=$(date +%Y-%m-%d_%H%M)
	mkdir -p /backups/db /backups/photos
	sqlite3 /data/rezeptkiste.db ".backup '/backups/db/rezeptkiste-$stamp.db'"
	gzip -f "/backups/db/rezeptkiste-$stamp.db"
	# Fotos ändern sich nie (Dateiname = Hash), daher reicht "nur neue kopieren"
	cp -a -u /data/photos/. /backups/photos/ 2>/dev/null || true
	find /backups/db -name 'rezeptkiste-*.db.gz' -mtime +"$KEEP_DAYS" -delete
	echo "$(date -Iseconds) Backup ok: rezeptkiste-$stamp.db.gz"
}

[ "${1:-}" = "now" ] && { run_backup; exit 0; }

echo "Backup-Dienst gestartet, täglich um $AT"
while true; do
	if [ "$(date +%H:%M)" = "$AT" ]; then
		run_backup || echo "$(date -Iseconds) Backup FEHLGESCHLAGEN"
		sleep 61
	fi
	sleep 30
done
