# Rezeptkiste

**Das Rezeptbuch eurer Familie, auf eurem eigenen Server.** Karteikarte oder Kochbuchseite fotografieren, Webseite
verlinken – eine KI macht daraus ein sauberes Rezept mit Zutaten und Schritten. Alle in der Familie können es finden,
kochen und ergänzen. Das Originalfoto bleibt immer erhalten.

![Startseite mit Rezepten, Suche und laufendem Backvorgang](docs/bilder/start.webp)

> **English:** Self-hosted family recipe box. Snap a photo of a recipe page and an AI model (Gemini, Claude or any
> OpenAI-compatible API) extracts ingredients and steps. Serving scaler, cooking timers, leftover finder, PDF export,
> [Home Assistant integration](https://github.com/asautermeister/rezeptkiste-homeassistant).
> SvelteKit + SQLite, runs with Docker. The interface is available in English and German, the documentation in German.

## Vom Zettel zum Rezept

| Foto der Karteikarte | Rezept in der App |
|:---:|:---:|
| <img src="docs/bilder/karte.webp" alt="Handgeschriebene Karteikarte „Omas Marmorkuchen“" width="380"> | <img src="docs/bilder/erkannt.webp" alt="Das erkannte Rezept in der App" width="300"> |

<sub>Nachgestelltes Beispiel. Alle Bilder zeigen erfundene Rezepte.</sub>

## Was sie kann

- **Erfassen:** Fotos (auch mehrere Seiten), PDF, Webseite oder eingefügter Text. Liest auch Fraktur und alte Handschrift.
- **Kochen:** Portionen umrechnen, Rezepte halbieren oder vierteln, alte und amerikanische Einheiten umwandeln, Schritte abhaken, Timer starten;
  der Bildschirm bleibt an.
- **Finden:** Suche und Filter nach Gang, Kategorien und Zeit.
- **Teilen:** als PDF, das meist auf eine Seite passt.
- **Gemeinsam nutzen:** eigene Konten per Einladungslink, „Rezept von Oma Hilde“, Foto vom fertigen Gericht.
- **Übersetzen:** Rezepte in bis zu neun Sprachen, Oberfläche auf Deutsch und Englisch.
- **Mitnehmen:** lässt sich auf dem Handy als App installieren, hell und dunkel.

## Zusatzfunktionen

Jede lässt sich in der Verwaltung ein- und ausschalten. Mehr dazu unter [Funktionen im Detail](docs/funktionen.md).

| Backen | Restekiste | Wochenplan | Einkaufsliste |
|:---:|:---:|:---:|:---:|
| <img src="docs/bilder/backen.webp" alt="Laufender Backvorgang mit Countdown" width="200"> | <img src="docs/bilder/reste.webp" alt="Restekiste mit passenden Rezepten" width="200"> | <img src="docs/bilder/wochenplan.webp" alt="Wochenplan mit Rezepten pro Tag" width="200"> | <img src="docs/bilder/einkaufsliste.webp" alt="Einkaufsliste aus dem Wochenplan" width="200"> |

| Funktion | Wofür | Anfangs |
|---|---|---|
| 🍞 **Backen** | Brot über Stunden begleiten: Phasen, Countdown, Fotos, Backprotokoll | an |
| 🥕 **Restekiste** | „Ich habe noch Zucchini und Feta …“ zeigt passende Rezepte | an |
| 🎲 **Würfeln** | „Was koche ich heute?“ schlägt ein Hauptgericht vor | an |
| 📅 **Wochenplan** | Rezepte auf Tage verteilen, mit Portionen | aus |
| 🛒 **Einkaufsliste** | aus Wochenplan oder Rezepten, zum Abhaken und Teilen | aus |
| 🌍 **Öffentliche Seite** | einzelne oder alle Rezepte ohne Anmeldung lesbar machen und teilen | aus |
| 🔑 **PocketID** | Anmelden über OpenID Connect, z. B. mit Passkey | aus |
| 📥 **Mealie-Import** | vorhandene Rezepte aus [Mealie](https://mealie.io) übernehmen | aus |
| 📄 **JSON-Datei** | viele Rezepte auf einmal [importieren und exportieren](docs/rezepte-json.md) | aus |
| 💾 **Nächtliches Backup** | die App [sichert selbst](docs/backup.md), ohne zweiten Container | aus |
| 🔌 **Schnittstelle** | andere Programme lesen Wochenplan, Einkaufsliste, Backvorgänge, Koch-Timer, Rezeptvorschlag und Status ([Details](docs/schnittstelle.md)) | aus |
| 🤖 **MCP-Server** | eine KI am Rechner, z. B. Claude Code, sucht und liest Rezepte und Wochenplan ([Details](docs/mcp.md)) | aus |

**Home Assistant:** Für die Schnittstelle gibt es eine [fertige Integration](https://github.com/asautermeister/rezeptkiste-homeassistant).
Sie bringt Wochenplan, Einkaufsliste, Back- und Koch-Timer aufs Dashboard und kann melden, wenn ein Timer abläuft.

## Ausprobieren

Ein Befehl genügt, Docker vorausgesetzt. Ein API-Key ist nicht nötig:

```bash
docker run --rm -it --init -p 127.0.0.1:3000:3000 -e ORIGIN=http://localhost:3000 -e EXTRACTOR=mock ghcr.io/asautermeister/rezeptkiste
```

<http://localhost:3000> öffnen und den Einrichtungs-Code aus dem Terminal eingeben. In diesem Modus liefert jedes
Foto dasselbe Beispielrezept. Am Ende der Einrichtung lässt sich die leere Kiste mit acht Beispielrezepten füllen.
`Strg+C` beendet die App und **löscht alles wieder**.

## Einrichten

Du brauchst einen Rechner mit Docker, auf dem noch kein Webserver läuft, und eine Domain, die auf ihn zeigt
(Ports 80 und 443 offen). Um HTTPS kümmert sich der mitgelieferte Caddy.

**1. Dateien holen**

```bash
mkdir rezeptkiste && cd rezeptkiste
curl -fsSLo docker-compose.yml https://raw.githubusercontent.com/asautermeister/rezeptkiste/main/examples/docker-compose.yml
curl -fsSLo .env https://raw.githubusercontent.com/asautermeister/rezeptkiste/main/.env.example
chmod 600 .env
```

**2. `.env` ausfüllen**

- `DOMAIN=rezepte.example.org` (Zeile ist auskommentiert, `#` entfernen)
- empfohlen: `SESSION_SECRET=` mit einem Wert aus `openssl rand -base64 48`. Leer erzeugt die App
  [selbst eins](docs/einstellungen.md#das-geheimnis-session_secret).

**3. Starten und den Einrichtungs-Code ablesen**

```bash
docker compose up -d
```

```bash
docker compose logs app
```

Dann die Domain im Browser öffnen. Die Einrichtung führt durch alles Weitere, auch durch den API-Key für die KI;
bei Google Gemini gibt es ihn [kostenlos](https://aistudio.google.com/apikey).

### NAS oder Container-Oberfläche

Ab Version 1.6.0 genügt ein einzelner Container. Pflicht ist nur `ORIGIN`, die Adresse wie im Browser, z. B.
`http://192.168.1.10:3000`. Den Einrichtungs-Code zeigt die Oberfläche im Log des Containers.

| System | Vorlage | So geht’s |
|---|---|---|
| **Portainer** | [`stack.yml`](examples/stack.yml) | *Stacks → Add stack*, einfügen, `ORIGIN` als Variable anlegen ([Anleitung](docs/installation.md#portainer)) |
| **Komodo** | [`stack.yml`](examples/stack.yml) oder [`komodo.toml`](examples/komodo.toml) | *Stack* anlegen, einfügen, `ORIGIN` unter *Environment* ([Anleitung](docs/installation.md#komodo)) |
| **Synology** | [`stack.yml`](examples/stack.yml) | *Container Manager → Projekt → Erstellen*, einfügen, `ORIGIN` in der Datei eintragen ([Anleitung](docs/installation.md#synology-container-manager)) |
| **Unraid** | [`rezeptkiste.xml`](templates/rezeptkiste.xml) | Vorlage auf den Server laden, dann *Add Container* ([Anleitung](docs/installation.md#unraid)) |

Es läuft schon ein Webserver, oder die App soll nur im Heimnetz laufen? Siehe
[Installation und Betrieb](docs/installation.md).

## Datenschutz

Rezepte, Fotos und Konten liegen nur auf deinem Server; die App lädt keine Schriften, Skripte oder Tracker von außen.
An den gewählten KI-Anbieter gehen beim Erkennen die Fotos, PDFs bzw. Texte und beim Übersetzen und Einordnen die
Rezepttexte. Sind mehrere eingerichtet, gehen sie bei einem Ausfall an den nächsten.

Bei der kostenlosen Gemini-Stufe darf Google Eingaben zur Produktverbesserung nutzen. Wer das nicht will, nimmt einen
anderen Anbieter oder ein eigenes Modell, z. B. mit Ollama:
[KI-Anbieter und Datenschutz](docs/einstellungen.md#rezept-erkennung-und-datenschutz).

## Dokumentation

| | |
|---|---|
| [Installation und Betrieb](docs/installation.md) | HTTPS, vorhandener Webserver, NAS und Portainer, Updates, Docker als Snap |
| [Einstellungen, KI und Sprachen](docs/einstellungen.md) | KI-Anbieter, Reihenfolge und Kosten, Übersetzungen, Aussperr-Notausgang |
| [Konten und Anmeldung](docs/konten.md) | Einladen, Passwort vergessen, PocketID |
| [Funktionen im Detail](docs/funktionen.md) | Backen, Wochenplan, öffentliche Seite, Mealie, Kategorien |
| [Schnittstelle](docs/schnittstelle.md) | Zugriffstokens, Adressen, Fehler, Home Assistant |
| [MCP-Server](docs/mcp.md) | eine KI am Rechner verbinden, Werkzeuge, Datenschutz |
| [Rezepte als JSON-Datei](docs/rezepte-json.md) | viele Rezepte importieren und exportieren, Aufbau der Datei |
| [Backup](docs/backup.md) | herunterladen, nächtlich sichern, wiederherstellen |
| [Konzept](KONZEPT.md) | Entscheidungen und Hintergründe |

## Mitmachen

Fehlerberichte, Ideen und Pull Requests sind willkommen, auf Deutsch oder Englisch: [CONTRIBUTING.md](CONTRIBUTING.md).
Sicherheitslücken bitte vertraulich melden: [SECURITY.md](SECURITY.md).

## Lizenz

[Apache License 2.0](LICENSE)
