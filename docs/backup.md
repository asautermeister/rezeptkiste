# Backup und Wiederherstellen

[← Zurück zur Übersicht](../README.md)

**In der App** (Verwaltung → Daten & Backup): „Backup herunterladen“ liefert alles – Datenbank mit Rezepten, Konten und
Einstellungen sowie alle Fotos – als eine `.tar`-Datei. „Backup einspielen“ lädt so eine Datei in Stücken hoch
(darum auch hinter Proxys mit Größengrenze), prüft sie vollständig und ersetzt dann alle Rezepte, Konten und
Einstellungen; Fotos werden nur ergänzt. Abgelehnt werden fremde oder beschädigte Dateien, Backups aus einer
neueren Version und Backups, nach denen sich kein Admin mehr anmelden könnte. Der vorige Stand bleibt als
`.backup/vorher-<zeit>.db` im Datenordner. Danach sind alle abgemeldet, offene Einladungen ungültig. In der App
gespeicherte API-Keys sind nur mit demselben `SESSION_SECRET` lesbar. Hat die App es
[selbst erzeugt](einstellungen.md#das-geheimnis-session_secret), steht es in `session-secret` im Datenordner und fehlt
im Backup mit Absicht: für einen Umzug getrennt aufheben.

Was [öffentlich](funktionen.md#öffentliche-rezeptseite) ist, kommt **nicht** aus dem Backup zurück: Es gelten weiter die
Einstellungen und Freigaben, die der Server vor dem Einspielen hatte. So wird nichts wieder öffentlich, was inzwischen
zurückgenommen ist. Nach einem Umzug auf einen neuen Server die Seite dort einschalten und die Rezepte neu freigeben.

**Auf dem Server** macht der Container `backup` jede Nacht (Standard 03:30, `BACKUP_TIME`):
- eine konsistente Kopie der Datenbank nach `backups/db/` (gzip, `BACKUP_KEEP_DAYS` = 30 Tage aufbewahrt)
- eine inkrementelle Kopie aller Fotos nach `backups/photos/`

Der Ordner ist `./backups` neben der Compose-Datei, anderswo per `BACKUP_PATH`. Sofort ein Backup auslösen:

```bash
docker compose exec backup sh /backup.sh now
```

Das sichert nur auf denselben Rechner. Für echte Sicherheit den Backup-Ordner zusätzlich woanders
hin spiegeln (z. B. restic oder rclone auf ein NAS oder einen Cloud-Speicher).

**Ohne zweiten Container** sichert die App auch selbst: *Verwaltung → Funktionen → Nächtliches Backup in der App*
(oder `FEATURE_NACHTBACKUP=1`), anfangs aus. Ordner und Dateien sind gleich aufgebaut wie oben, Uhrzeit und
Aufbewahrung stehen in der Verwaltung (oder `BACKUP_TIME`, `BACKUP_KEEP_DAYS`). Die Uhrzeit gilt in der Zeitzone des
Containers, also meist UTC; mit `TZ=Europe/Berlin` in der `.env` passt sie. War die App zur Backup-Zeit aus, holt sie
den Lauf nach. Fehler erscheinen auf der Übersicht der Verwaltung.

Unter *Daten & Backup* lässt sich jeder Stand samt Fotos als `.tar` herunterladen und dort auch wieder einspielen.

Ohne weitere Angabe landet alles in `/data/backups`, also **im selben Volume wie die Daten**. Das hilft gegen
versehentliches Löschen, nicht gegen ein verlorenes Volume. Besser ist ein eigener Ordner, z. B. in der
`compose.override.yaml` (nur bei Weg B; bei Weg A direkt in der `docker-compose.yml` ergänzen):

```yaml
services:
  app:
    environment:
      BACKUP_DIR: /backups
    volumes:
      - ./backups:/backups
  backup:
    profiles: [aus]        # Backup-Container nicht mehr starten
```

Die App läuft als Benutzer 1000 und muss dort schreiben dürfen:

```bash
mkdir -p backups && sudo chown -R 1000:1000 backups
```

Ein schon laufender Backup-Container verschwindet mit `docker compose rm -sf backup`.

**Wiederherstellen von Hand:** `docker compose stop app`, dann die gewünschte `rezeptkiste-*.db.gz` entpackt als
`rezeptkiste.db` und die Fotos nach `photos/` ins Volume `rezeptkiste-data` kopieren, z. B. mit
`docker run --rm -it -v rezeptkiste-data:/data -v "$PWD/backups":/b alpine sh`,
danach `docker compose start app`. Hier gelten danach die Einstellungen und Freigaben aus dem Backup, bei Backups
von vor Version 1.6.6 mit eingeschalteter öffentlicher Seite also alle Rezepte: *Verwaltung → Öffentliche Seite* prüfen.
