# Installation und Betrieb

[← Zurück zur Übersicht](../README.md)

Die Rezeptkiste ist ein einzelner Container, der nur HTTP spricht (Port 3000). Für den Einsatz mit Handys
gehört **HTTPS** davor – ohne funktionieren Teilen, „Bildschirm bleibt an“ und die Installation als App
nicht, und Passwörter gingen unverschlüsselt durchs Netz. Dafür gibt es zwei Wege. Wer ein NAS oder eine Oberfläche
wie Portainer benutzt, nimmt [Weg C](#c-portainer-komodo-synology-unraid):

| | A: alles in Docker | B: vorhandener Webserver |
|---|---|---|
| Für wen | eigener Server oder Rechner, auf dem noch kein Webserver läuft | es läuft schon Caddy, nginx, Traefik o. ä. (z. B. für andere Dienste) |
| Datei | [`examples/docker-compose.yml`](../examples/docker-compose.yml) | [`compose.yaml`](../compose.yaml) |
| HTTPS | Caddy-Container holt das Let's-Encrypt-Zertifikat selbst | macht der vorhandene Webserver |
| Klon nötig | nein, nur die eine Datei + `.env` | ja (oder `compose.yaml` + `.env.example` kopieren) |

In beiden Fällen braucht es eine (Sub-)Domain, deren DNS auf den Rechner zeigt. Zu Hause hinter einem
Router heißt das: Ports 80 und 443 an den Rechner weiterleiten (bei wechselnder IP mit DynDNS).
Wer die App nur im Heimnetz oder per VPN (z. B. Tailscale) nutzt, kann sich das Zertifikat auch anders
besorgen – wichtig ist nur, dass `ORIGIN` genau der Adresse im Browser entspricht. Passt es nicht, lehnt die App
jedes Formular ab; Einrichtung und Anmeldung zeigen dann einen Hinweis mit der richtigen Zeile zum Kopieren.
Bei Weg A kommt `ORIGIN` aus `DOMAIN`, dort also `DOMAIN` anpassen.

## A: Alles in Docker (mit Caddy)

```bash
mkdir rezeptkiste && cd rezeptkiste
curl -fsSLo docker-compose.yml https://raw.githubusercontent.com/asautermeister/rezeptkiste/main/examples/docker-compose.yml
curl -fsSLo .env https://raw.githubusercontent.com/asautermeister/rezeptkiste/main/.env.example
chmod 600 .env
```

In `.env` eine Zeile `DOMAIN=rezepte.example.org` ergänzen und `SESSION_SECRET` ausfüllen (Wert aus
`openssl rand -base64 48`). `ORIGIN`, Port und Proxy-Einstellungen setzt die Beispieldatei selbst; API-Key und
alles Weitere fragt die Einrichtung in der App ab. Dann:

```bash
docker compose up -d
```

Nach einigen Sekunden läuft die App unter `https://rezepte.example.org`. Die Beispieldatei startet drei
Container: die App (von außen nicht erreichbar), Caddy (Ports 80/443) und das nächtliche Backup nach `./backups`.

## B: Hinter einem vorhandenen Webserver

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
| `SESSION_SECRET` | `openssl rand -base64 48`; leer erzeugt die App ab 1.6.0 [selbst eins](einstellungen.md#das-geheimnis-session_secret) |
| `ADDRESS_HEADER` | `X-Forwarded-For` (hinter einem Proxy; sonst sieht die Login-Sperre nur dessen Adresse) |
| `HOST_PORT` | freier Port, an den der Webserver weiterleitet (Standard 3000) |

API-Key, Anmeldung und Funktionen fragt die Einrichtung in der App ab; sie lassen sich auch hier setzen, siehe
[`.env.example`](../.env.example). Starten:

```bash
docker compose up -d
curl -sI http://127.0.0.1:3000/login | head -1     # → HTTP/1.1 200 OK
```

Die App lauscht nur auf `127.0.0.1`; der Webserver leitet die Domain dorthin weiter. Beispiel für Caddy:
[`deploy/Caddyfile.example`](../deploy/Caddyfile.example). Wichtig bei jedem Webserver: Uploads bis 260 MB
erlauben (bis zu 10 Fotos à 25 MB), bei nginx z. B. `client_max_body_size 260m;`.

Compose holt das fertige Image `ghcr.io/asautermeister/rezeptkiste` (amd64 und arm64, also auch
Raspberry Pi 4/5). Wer lieber selbst baut: `docker compose up -d --build`.

## C: Portainer, Komodo, Synology, Unraid

Ein einzelner Container ohne Klon und ohne `.env`, **ab Version 1.6.0**. Für Portainer, Komodo und Synology ist es
dieselbe Datei: [`examples/stack.yml`](../examples/stack.yml), Unraid hat eine eigene Vorlage.

Überall gilt:

- **Pflicht ist nur `ORIGIN`**, die Adresse genau wie im Browser, z. B. `http://192.168.1.10:3000`. Stimmt sie nicht,
  zeigt die Einrichtung die richtige Zeile zum Kopieren.
- Den **Einrichtungs-Code** schreibt die App beim Start ins Log des Containers.
- Die App ist zunächst im ganzen Heimnetz erreichbar, ohne HTTPS. Für den Zugriff von außen gehört ein Webserver
  davor; dann `ORIGIN` auf die `https://`-Adresse und `ADDRESS_HEADER` auf `X-Forwarded-For` setzen.
- Die App [sichert jede Nacht selbst](backup.md), im selben Volume wie die Daten. Ab und zu unter *Verwaltung → Daten &
  Backup* einen Stand herunterladen.

| Variable | Bedeutung |
|---|---|
| `ORIGIN` | Pflicht, Adresse im Browser |
| `HOST_PORT` | anderer Port, falls 3000 belegt ist; dann auch in `ORIGIN` ändern |
| `SESSION_SECRET` | eigenes Geheimnis; leer erzeugt die App [selbst eins](einstellungen.md#das-geheimnis-session_secret) |
| `ADDRESS_HEADER` | nur hinter einem Webserver: `X-Forwarded-For` |
| `TZ` | Zeitzone, Standard `Europe/Berlin` |
| `REZEPTKISTE_VERSION` | feste Version statt `latest`, z. B. `1.6.0` |

### Portainer

1. *Stacks → Add stack*, Name `rezeptkiste`, *Web editor*.
2. Den Inhalt von [`stack.yml`](../examples/stack.yml) einfügen.
3. Unter *Environment variables* `ORIGIN` anlegen, dann *Deploy the stack*.
4. Den Code im Log des Containers ablesen (*Containers → rezeptkiste-app-1 → Logs*).

**Update:** im Stack *Update the stack* wählen und dabei das Image neu laden lassen (*Re-pull image*).

### Komodo

1. Einen *Stack* anlegen und den Server wählen.
2. Entweder den Inhalt von [`stack.yml`](../examples/stack.yml) in der Oberfläche einfügen oder als Git-Repo
   `asautermeister/rezeptkiste` mit der Datei `examples/stack.yml` angeben.
3. Unter *Environment* `ORIGIN = http://192.168.1.10:3000` eintragen und *Deploy*.
4. Den Code im Log des Stacks ablesen.

Wer Resource Syncs nutzt, übernimmt [`komodo.toml`](../examples/komodo.toml).

**Update:** Komodo zeigt neue Images an; mit *Auto Update* spielt es sie selbst ein.

### Synology Container Manager

Braucht DSM 7.2 oder neuer.

1. In der *File Station* einen Ordner anlegen, z. B. `docker/rezeptkiste`.
2. *Container Manager → Projekt → Erstellen*, Name `rezeptkiste`, als Pfad den Ordner wählen und als Quelle
   „docker-compose.yml erstellen“.
3. Den Inhalt von [`stack.yml`](../examples/stack.yml) einfügen und die Zeile mit `ORIGIN` durch die eigene Adresse
   ersetzen:

   ```yaml
      ORIGIN: http://192.168.1.10:3000
   ```

4. Das Web-Portal über die Web Station auslassen, die App hat ihren eigenen Port. Fertigstellen.
5. Den Code im Log des Containers ablesen.

HTTPS geht mit dem eingebauten Reverse Proxy (*Systemsteuerung → Anmeldeportal → Erweitert → Reverse Proxy*): Quelle ist
die Domain mit HTTPS, Ziel `http://localhost:3000`. Danach in der *YAML-Konfiguration* des Projekts `ORIGIN` und
`ADDRESS_HEADER` anpassen und neu bereitstellen.

**Update:** Projekt stoppen, das Image neu laden und das Projekt neu erstellen. Die Daten liegen im Volume
`rezeptkiste-data` und bleiben dabei erhalten. Beim Löschen des Projekts das Volume behalten.

### Unraid

In den Community Applications steht die Rezeptkiste noch nicht. Die Vorlage lässt sich schon von Hand nutzen, im
Terminal des Servers:

```bash
curl -fsSLo /boot/config/plugins/dockerMan/templates-user/my-rezeptkiste.xml https://raw.githubusercontent.com/asautermeister/rezeptkiste/main/templates/rezeptkiste.xml
```

1. *Docker → Add Container*, unter *Template* `rezeptkiste` wählen.
2. *Address in the browser* ausfüllen und *Apply*.
3. Auf das Symbol klicken und unter *Logs* den Code ablesen.

Die Daten liegen in `/mnt/user/appdata/rezeptkiste`, die App läuft als `nobody:users`. Meldet das Log, dass sich dort
nichts anlegen lässt:

```bash
chown -R 99:100 /mnt/user/appdata/rezeptkiste
```

**Update:** wie bei anderen Containern über *Check for Updates*.

## Erster Start: die Einrichtung

Eine neue Installation öffnet die **Einrichtung**. Den Code dafür schreibt die App beim Start ins Log:

```bash
docker compose logs app
```

Bei Weg C steht er im Log des Containers in der jeweiligen Oberfläche. Damit legst du dein Admin-Konto an. Danach geht es Schritt für Schritt durch Funktionen, KI-Anbieter, Sprachen und
Anmeldung. Jeder Schritt lässt sich überspringen und später unter *Verwaltung* ändern.

Zum Ausprobieren füllt „Beispielrezepte laden“ am Ende die leere Kiste, ganz ohne KI. Unter *Verwaltung → Daten & Backup*
lassen sich die Beispiele wieder entfernen; was ihr inzwischen bearbeitet oder mit Foto versehen habt, bleibt.

## Updates

```bash
docker compose pull && docker compose up -d
```

Das gilt für A und B, für C steht es [oben](#c-portainer-komodo-synology-unraid) je System. Feste Version statt `latest`, z. B. `REZEPTKISTE_IMAGE=ghcr.io/asautermeister/rezeptkiste:1.6.10`
in `.env`.
Datenbank-Änderungen spielt die App beim Start selbst ein.

Automatisch per Cron: [`deploy/update-on-server.sh`](../deploy/update-on-server.sh) holt neue Commits und
neue Images und startet die App nur neu, wenn sich etwas geändert hat. Docker braucht root, also in die
root-Crontab (`sudo crontab -e`):

```
*/15 * * * *  /home/USER/rezeptkiste/deploy/update-on-server.sh >> /var/log/rezeptkiste-update.log 2>&1
```

Welche Updates ankommen, bestimmt `REZEPTKISTE_IMAGE`: `…:latest` bei jedem Release, `…:main` nach jedem
Merge, `…:1.3.2` gar nicht. Ins Log kommt nur etwas, wenn aktualisiert wurde oder ein Fehler auftrat.
Wer aus dem Quellcode baut, hängt `--build` an.

## Eigene Anpassungen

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
