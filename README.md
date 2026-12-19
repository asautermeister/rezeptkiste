# Rezeptkiste

Familien-Rezeptbuch zum Selbsthosten: Rezepte abfotografieren (Kochbücher, Karteikarten, Ausdrucke,
Handschrift), per KI in ein einheitliches Format bringen, prüfen, durchsuchen und zusammen nutzen.
Die Originalfotos bleiben immer erhalten.

> **English:** Self-hosted family recipe box. Snap a photo of a recipe page and an AI model (Gemini or
> Claude) extracts ingredients and steps. Serving scaler, cooking timers, leftover finder, PDF export.
> SvelteKit + SQLite, runs with Docker. The user interface is German only.

## Was sie kann

- **Erfassen:** Foto(s) einer Rezeptseite (auch mehrere Seiten oder mehrere Rezepte pro Seite), Text einfügen
  oder Webseite importieren. Die KI liest Titel, Zutaten, Schritte, Zeiten und Kategorien aus – auch
  Fraktur und alte Handschrift.
- **Kochen:** Portionsrechner, Umrechnung alter und amerikanischer Einheiten, Schritte abhaken,
  Timer für Zeitangaben („50 Minuten backen“), Bildschirm bleibt an.
- **Finden:** Suche, Filter nach Gang, Kategorien und Zeit, „Was koche ich heute?“-Würfel und die
  **Restekiste** („Ich habe noch Zucchini und Feta …“).
- **Teilen:** PDF (passt meist auf eine Seite) zum Ansehen, Drucken oder Weiterschicken.
- **Familie:** eigene Konten per Einladungslink, „Rezept von Oma Hilde“, Foto vom fertigen Gericht.
- Läuft als PWA auf dem Handy, hell und dunkel.

Konzept und Hintergründe: [KONZEPT.md](KONZEPT.md)

## Ausprobieren (ohne API-Key)

Voraussetzung: Docker mit Compose.

```bash
git clone https://github.com/asautermeister/rezeptkiste.git
cd rezeptkiste
cp .env.example .env
```

In `.env` setzen: `APP_PASSWORD=test`, `SESSION_SECRET=` mit einem Wert aus `openssl rand -base64 48`,
`EXTRACTOR=mock`. Dann:

```bash
docker compose up -d app
```

Die App läuft auf <http://localhost:3000>. Anmelden mit einem beliebigen Namen und dem Passwort `test`.
`mock` erkennt keine echten Fotos, sondern liefert immer ein Beispielrezept.

## Betrieb

Die Rezeptkiste ist ein einzelner Container, der nur HTTP spricht (Port 3000). Für den Einsatz mit Handys
gehört **HTTPS** davor – ohne funktionieren Teilen, „Bildschirm bleibt an“ und die Installation als App
nicht, und Passwörter gingen unverschlüsselt durchs Netz. Dafür gibt es zwei Wege:

| | A: alles in Docker | B: vorhandener Webserver |
|---|---|---|
| Für wen | eigener Server oder Rechner, auf dem noch kein Webserver läuft | es läuft schon Caddy, nginx, Traefik o. ä. (z. B. für andere Dienste) |
| Datei | [`examples/docker-compose.yml`](examples/docker-compose.yml) | [`compose.yaml`](compose.yaml) |
| HTTPS | Caddy-Container holt das Let's-Encrypt-Zertifikat selbst | macht der vorhandene Webserver |
| Klon nötig | nein, nur die eine Datei + `.env` | ja (oder `compose.yaml` + `.env.example` kopieren) |

In beiden Fällen braucht es eine (Sub-)Domain, deren DNS auf den Rechner zeigt. Zu Hause hinter einem
Router heißt das: Ports 80 und 443 an den Rechner weiterleiten (bei wechselnder IP mit DynDNS).
Wer die App nur im Heimnetz oder per VPN (z. B. Tailscale) nutzt, kann sich das Zertifikat auch anders
besorgen – wichtig ist nur, dass `ORIGIN` genau der Adresse im Browser entspricht.

### A: Alles in Docker (mit Caddy)

```bash
mkdir rezeptkiste && cd rezeptkiste
curl -fsSLo docker-compose.yml https://raw.githubusercontent.com/asautermeister/rezeptkiste/main/examples/docker-compose.yml
curl -fsSLo .env https://raw.githubusercontent.com/asautermeister/rezeptkiste/main/.env.example
chmod 600 .env
```

In `.env` eine Zeile `DOMAIN=rezepte.example.org` ergänzen und `APP_PASSWORD`, `SESSION_SECRET`
(`openssl rand -base64 48`) und den API-Key ausfüllen (`ORIGIN`, Port und Proxy-Einstellungen
setzt die Beispieldatei selbst). Dann:

```bash
docker compose up -d
```

Nach einigen Sekunden läuft die App unter `https://rezepte.example.org`. Die Beispieldatei startet drei
Container: die App (von außen nicht erreichbar), Caddy (Ports 80/443) und das nächtliche Backup nach `./backups`.

### B: Hinter einem vorhandenen Webserver

```bash
git clone https://github.com/asautermeister/rezeptkiste.git
cd rezeptkiste
cp .env.example .env
chmod 600 .env
```

In `.env` mindestens ausfüllen:

| Variable | Bedeutung |
|---|---|
| `ORIGIN` | öffentliche Adresse, z. B. `https://rezepte.example.org` |
| `APP_PASSWORD` | gemeinsames Start-Passwort für die Familie |
| `SESSION_SECRET` | `openssl rand -base64 48` |
| `GEMINI_API_KEY` | von <https://aistudio.google.com/apikey> (oder `EXTRACTOR=claude` + `ANTHROPIC_API_KEY`) |
| `ADDRESS_HEADER` | `X-Forwarded-For` |
| `HOST_PORT` | freier Port, an den der Webserver weiterleitet (Standard 3000) |

Alle weiteren Einstellungen sind in [`.env.example`](.env.example) beschrieben. Starten:

```bash
docker compose up -d
curl -sI http://127.0.0.1:3000/login | head -1     # → HTTP/1.1 200 OK
```

Die App lauscht nur auf `127.0.0.1`; der Webserver leitet die Domain dorthin weiter. Beispiel für Caddy:
[`deploy/Caddyfile.example`](deploy/Caddyfile.example). Wichtig bei jedem Webserver: Uploads bis 260 MB
erlauben (bis zu 10 Fotos à 25 MB), bei nginx z. B. `client_max_body_size 260m;`.

Compose holt das fertige Image `ghcr.io/asautermeister/rezeptkiste` (amd64 und arm64, also auch
Raspberry Pi 4/5). Wer lieber selbst baut: `docker compose up -d --build`.

### Updates

```bash
docker compose pull && docker compose up -d
```

Das gilt für A und B. Feste Versionen statt `latest`: `REZEPTKISTE_IMAGE=ghcr.io/asautermeister/rezeptkiste:1.2.1`
in `.env`.
Datenbank-Änderungen spielt die App beim Start selbst ein.

Automatisch per Cron: [`deploy/update-on-server.sh`](deploy/update-on-server.sh) holt neue Commits und
neue Images und startet die App nur neu, wenn sich etwas geändert hat. Docker braucht root, also in die
root-Crontab (`sudo crontab -e`):

```
*/15 * * * *  /home/USER/rezeptkiste/deploy/update-on-server.sh >> /var/log/rezeptkiste-update.log 2>&1
```

Welche Updates ankommen, bestimmt `REZEPTKISTE_IMAGE`: `…:latest` bei jedem Release, `…:main` nach jedem
Merge, `…:1.2.1` gar nicht. Ins Log kommt nur etwas, wenn aktualisiert wurde oder ein Fehler auftrat.
Wer aus dem Quellcode baut, hängt `--build` an.

### Eigene Anpassungen

Was nicht in `.env` passt (anderes Netzwerk, zusätzliche Optionen), gehört in eine
`compose.override.yaml` neben `compose.yaml` – Compose liest sie automatisch, und sie steht nicht in git.
Beispiel mit normalem Docker:

```yaml
services:
  app:
    security_opt: [no-new-privileges:true]
```

**Docker als Snap (Ubuntu):** Snap-Docker kann weder versteckte Ordner noch `/etc` lesen und startet
nicht mit `no-new-privileges`. Den Klon daher in einen normalen Ordner legen; wer die Geheimnisse
woanders aufbewahrt, setzt `REZEPTKISTE_ENV_FILE` (z. B. auf `/var/snap/docker/common/rezeptkiste/env`).

## Rezept-Erkennung und Datenschutz

Austauschbar über `EXTRACTOR` (`src/lib/server/extractor/`):

| `EXTRACTOR` | Standardmodell | Key | Kosten |
|---|---|---|---|
| `gemini` (Standard) | `gemini-3.6-flash`, bei Überlastung Fallbacks | `GEMINI_API_KEY` | kostenlose Stufe mit Tageskontingent |
| `claude` | `claude-opus-5-5` | `ANTHROPIC_API_KEY` | ca. 5–8 Cent pro Seite |
| `mock` | – | – | – |

**Was das Haus verlässt:** Beim Erkennen gehen die Rezeptfotos bzw. der Text an den gewählten
KI-Anbieter, beim Neu-Einordnen nur Rezepttexte. Alles andere – Konten, Rezepte, Fotos – bleibt auf dem
eigenen Server; die App lädt keine Schriften, Skripte oder Tracker von außen. Bei der kostenlosen
Gemini-Stufe darf Google Eingaben zur Produktverbesserung nutzen; wer das nicht will, nimmt die bezahlte
Stufe oder `EXTRACTOR=claude`.

Ist das Tageskontingent aufgebraucht (z. B. beim Digitalisieren eines ganzen Kochbuchs), meldet die App
das; Rezepte mit Fehler lassen sich später per „Erneut erkennen“ nachholen.
Modell, Token-Verbrauch und Rohantwort jeder Erkennung stehen in der Tabelle `jobs`.

## Konten und Einladungen

- **Start:** Alle melden sich mit einem Namen und dem gemeinsamen `APP_PASSWORD` an.
- **Erstes Konto = Admin:** Wer als Erstes unter *Mein Profil* (Menü rechts oben) ein eigenes
  Passwort festlegt, wird Admin.
- **Einladen:** Jedes Mitglied kann unter *Jemanden einladen* einen Einmal-Link erzeugen und per
  Messenger, Mail oder Teilen-Menü verschicken (7 Tage gültig). Beim Öffnen vergibt die Person
  ihren Namen und ein Passwort.
- **Alte Namen:** Wer bisher mit dem gemeinsamen Passwort unter einem Namen angemeldet war, behält
  seine Rezepte – entweder selbst im Profil ein Passwort setzen oder in der *Verwaltung* „Einladen“
  neben dem Namen wählen.
- **Passwort vergessen:** Admin erzeugt in der *Verwaltung* einen Reset-Link (2 Tage gültig).
- **Gemeinsames Passwort abschalten:** in der *Verwaltung*, sobald alle ein eigenes haben.
- Passwort ändern oder „Andere Geräte abmelden“ meldet alle anderen Sitzungen ab.

### Anmeldung über PocketID (OpenID Connect)

Optional zusätzlich zum Passwort: Beim Anbieter (PocketID oder ein anderer OpenID-Connect-Dienst)
einen Client mit der Rückleitungs-Adresse `<ORIGIN>/login/oidc/callback` anlegen und in `.env`
`OIDC_ISSUER`, `OIDC_CLIENT_ID` und `OIDC_CLIENT_SECRET` setzen (siehe [`.env.example`](.env.example)).
Dann erscheint auf der Anmeldeseite „Mit PocketID anmelden“.

- Wer sich zum ersten Mal so anmeldet, bekommt automatisch ein Konto mit dem Namen vom Anbieter
  (bei Gleichstand nummeriert). Wer hinein darf, regelt man beim Anbieter (z. B. erlaubte Gruppen in PocketID).
- Bestehende Konten verknüpft man unter *Mein Profil* → „Mit PocketID verknüpfen“; Rezepte und Rolle bleiben.
- Ein verknüpftes Konto zählt als eigener Zugang: Es bleibt angemeldet, wenn das gemeinsame Passwort
  abgeschaltet wird, und ist über das gemeinsame Passwort nicht mehr erreichbar.
- Gibt es noch keinen Admin, wird das erste Konto mit eigenem Zugang Admin – auch über PocketID.

## Was koche ich heute?

Der Würfel auf der Startseite zieht ein zufälliges **Hauptgericht** (Filter: vegetarisch, bis 30 Min.).
Den Gang bestimmt die Erkennung bei neuen Rezepten; süße Hauptgerichte wie Kaiserschmarrn oder
Dampfnudeln zählen dazu, Pudding nicht. Für ältere Rezepte einmalig in der *Verwaltung*
„Rezepte neu einordnen“ (siehe unten). Korrigieren geht beim Bearbeiten.

## Kategorien

Kategorien kommen aus einer festen Liste in Gruppen – Ernährung, Küche, Hauptzutat, Art & Zubereitung,
Anlass & Saison (`src/lib/tags.ts`, mit Synonymen: „BBQ“ wird „Grillen“, „Cookies“ wird „Plätzchen“).
Der Gang ist ein eigenes Feld, „schnell“ ergibt sich aus den Zeiten; beides ist keine Kategorie.
Freie Schlagwörter („Omas Liebling“) bleiben möglich und stehen im Filter unter „Weitere“.

Neue Rezepte bekommen Gang und Kategorien bei der Erkennung. Ältere ordnet die KI auf Knopfdruck in der
*Verwaltung* neu ein („Rezepte neu einordnen“, nur Text, keine Fotos); freie Schlagwörter und ein schon
gesetzter Gang bleiben dabei. Ändert sich die Liste wesentlich, `TAG_VERSION` erhöhen – dann bietet die
Verwaltung die Neu-Einordnung wieder an.

## Backup

Der Container `backup` macht jede Nacht (Standard 03:30, `BACKUP_TIME`):
- eine konsistente Kopie der Datenbank nach `backups/db/` (gzip, `BACKUP_KEEP_DAYS` = 30 Tage aufbewahrt)
- eine inkrementelle Kopie aller Fotos nach `backups/photos/`

Der Ordner ist `./backups` neben der Compose-Datei, anderswo per `BACKUP_PATH`. Sofort ein Backup auslösen:

```bash
docker compose exec backup sh /backup.sh now
```

Das sichert nur auf denselben Rechner. Für echte Sicherheit den Backup-Ordner zusätzlich woanders
hin spiegeln (z. B. restic oder rclone auf ein NAS oder einen Cloud-Speicher).

**Wiederherstellen:** `docker compose stop app`, dann die gewünschte `rezeptkiste-*.db.gz` entpackt als
`rezeptkiste.db` und die Fotos nach `photos/` ins Volume `rezeptkiste-data` kopieren, z. B. mit
`docker run --rm -it -v rezeptkiste-data:/data -v "$PWD/backups":/b alpine sh`,
danach `docker compose start app`.

## Entwicklung

Node.js 22 oder neuer.

```bash
npm install
DATA_DIR=./data APP_PASSWORD=test SESSION_SECRET=dev EXTRACTOR=mock npm run dev
```

Für den Webseiten-Import mit einer Testseite auf `localhost` zusätzlich `WEBIMPORT_ALLOW_PRIVATE=1` setzen
(nur lokal – im Betrieb sperrt die App absichtlich alle internen Adressen).

- `npm run check`: Typprüfung
- `npm run build && node build`: Produktions-Build lokal starten

Beiträge sind willkommen – siehe [CONTRIBUTING.md](CONTRIBUTING.md).
Sicherheitslücken bitte vertraulich melden: [SECURITY.md](SECURITY.md).

## Lizenz

[Apache License 2.0](LICENSE)
