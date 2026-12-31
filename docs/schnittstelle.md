# Schnittstelle

[← Zurück zur Übersicht](../README.md)

Über `/api/v1/` können andere Programme aus der Rezeptkiste lesen. Gedacht ist sie vor allem für Home Assistant.
Dafür gibt es eine [eigene Integration](https://github.com/asautermeister/rezeptkiste-homeassistant), ohne sie geht es mit der
[REST-Integration](#home-assistant).

## Einschalten

1. *Verwaltung → Funktionen → Schnittstelle für andere Programme* einschalten (oder `FEATURE_API=1`)
2. Unter *Verwaltung → Schnittstelle* ein Token anlegen, am besten eins pro Programm. Für Home Assistant genügt
   also eins mit allen Bereichen, die es anzeigen soll. Es wird nur einmal angezeigt.

Für jedes Token legst du fest, was es lesen darf: Wochenplan, neueste Einkaufsliste, laufende Backvorgänge,
Koch-Timer, Rezeptvorschlag und Status. Bei Backvorgängen und Koch-Timern sind es die **aller Personen, mit Namen**. In der App
selbst sieht weiterhin jede Person nur die eigenen.
Die Bereiche lassen sich nachträglich nicht ändern; dafür legst du ein neues Token an.

Für KI-Programme gibt es zusätzlich den [MCP-Server](mcp.md). Nur er nutzt den Bereich *Alle Rezepte*.

## Anfragen

Das Token gehört in den Kopf der Anfrage, nie in die Adresse:

```bash
curl -H "Authorization: Bearer rezeptkiste_…" https://rezepte.example.org/api/v1/info
```

| Adresse | Inhalt |
|---|---|
| `GET /api/v1/info` | feste Kennung der Installation, Version der App und der Schnittstelle, freigegebene Bereiche, eingeschaltete Funktionen |
| `GET /api/v1/wochenplan?von=…&bis=…` | Wochenplan, höchstens 92 Tage. Ohne Angabe heute und die 6 Tage danach |
| `GET /api/v1/timer` | laufende Backphasen und Koch-Timer aller Personen, der früheste zuerst |
| `GET /api/v1/einkaufsliste` | die neueste Einkaufsliste mit allen Einträgen |
| `GET /api/v1/vorschlag?veg=1&schnell=1` | ein zufälliges Hauptgericht, bei jedem Abruf neu |
| `GET /api/v1/status` | offene Probleme, letztes Backup, Zahl der Rezepte |

### Grunddaten

```json
{
  "installation_id": "0f0c6a52-…",
  "name": "Rezeptkiste",
  "version": "1.6.15",
  "api_version": 1,
  "now": "2026-12-23T17:20:00.000Z",
  "scopes": ["wochenplan", "backen"],
  "features": { "backen": true, "wochenplan": true, "einkaufsliste": false, "wuerfeln": true }
}
```

### Wochenplan

Jeder Tag des Zeitraums steht in `days`, auch wenn nichts geplant ist. Ohne `von` ist der erste Eintrag also heute, und zwar
in der Zeitzone des Servers (Variable `TZ`, im Container meist UTC). Titel kommen in der ersten Rezeptsprache der
Installation. `servings` ist die geplante Menge, sonst die aus dem Rezept.

```json
{
  "now": "2026-12-23T17:20:00.000Z",
  "from": "2026-12-23",
  "to": "2026-12-29",
  "days": [
    {
      "date": "2026-12-23",
      "entries": [
        {
          "id": 12,
          "recipe": { "id": 41, "title": "Linsen mit Spätzle", "url": "https://rezepte.example.org/rezept/41" },
          "course": "hauptgericht",
          "servings": 4,
          "servings_unit": "Portionen",
          "prep_min": 25,
          "cook_min": 40,
          "rest_min": null
        }
      ]
    }
  ]
}
```

### Timer

Zwei Arten, zu unterscheiden an `kind`: Backphasen (`bake`, Bereich *Backen*) und Koch-Timer aus den Rezeptschritten (`cook`,
Bereich *Koch-Timer*). Das Token bekommt nur die Arten, deren Bereich es lesen darf. Weitere Arten können dazukommen:
Überspringe, was du nicht kennst.

**Backphasen:** Zu jedem Backvorgang gibt es die gerade laufende
Phase. Ist sie abgelaufen, bleibt sie stehen, bis jemand in der App weiterschaltet: Vergleiche also `ends_at` mit
`now`. Wird die Restzeit geändert, ändert sich `ends_at`, die `id` bleibt. Ist das Rezept gelöscht, sind `id` und `url` darin
`null`. Backvorgänge gesperrter Personen fehlen.

```json
{
  "now": "2026-12-23T17:20:00.000Z",
  "timers": [
    {
      "id": "bake-12-1",
      "kind": "bake",
      "label": "Stückgare",
      "person": "Anna",
      "recipe": { "id": 7, "title": "Bauernbrot", "url": "https://rezepte.example.org/rezept/7" },
      "phase": 2,
      "phases": 3,
      "next": "Backen",
      "started_at": "2026-12-23T17:05:00.000Z",
      "ends_at": "2026-12-23T18:05:00.000Z"
    }
  ]
}
```

**Koch-Timer** laufen im Browser. Er meldet Start, „+1“ und Ende an den Server, aber nur, solange es ein gültiges Token mit dem
Bereich *Koch-Timer* gibt. Ohne Netz läuft der Timer normal weiter, die Meldung kommt nach. Ein abgelaufener bleibt stehen, bis
ihn jemand ausschaltet, höchstens 10 Minuten. Darf kein Token mehr Koch-Timer lesen, löscht der Server alle gemeldeten.

`step` ist der Schritt im Rezept, `seconds` die eingestellte Dauer. `phase`, `phases` und `next` sind hier immer `null`.

```json
{
  "id": "cook-31",
  "kind": "cook",
  "label": "Schritt 3",
  "person": "Bernd",
  "recipe": { "id": 9, "title": "Nudelauflauf", "url": "https://rezepte.example.org/rezept/9" },
  "step": 3,
  "seconds": 600,
  "phase": null,
  "phases": null,
  "next": null,
  "started_at": "2026-12-23T17:18:00.000Z",
  "ends_at": "2026-12-23T17:28:00.000Z"
}
```

### Einkaufsliste

Gibt es noch keine Liste, ist `list` gleich `null`. Abhaken geht nur in der App.

```json
{
  "now": "2026-12-23T17:20:00.000Z",
  "list": {
    "id": 3,
    "title": "Einkauf",
    "url": "https://rezepte.example.org/einkaufsliste/3",
    "from": "2026-12-23",
    "to": "2026-12-29",
    "created_at": "2026-12-23T08:12:00.000Z",
    "total": 2,
    "open": 1,
    "entries": [
      { "id": 31, "text": "500 g Linsen", "note": null, "done": false },
      { "id": 32, "text": "Spätzle", "note": null, "done": true }
    ]
  }
}
```

### Rezeptvorschlag

„Was koche ich heute?“ wie in der App, dafür muss *Würfeln* eingeschaltet sein. Alle Filter sind freiwillig: `veg=1` nur
vegetarisch, `schnell=1` höchstens 30 Minuten, `ohne=41,7` lässt diese Rezepte aus, solange es andere gibt. `count` ist die
Zahl der passenden Rezepte. Passt keins, ist `recipe` gleich `null`.

```json
{
  "now": "2026-12-23T17:20:00.000Z",
  "count": 23,
  "recipe": { "id": 41, "title": "Linsen mit Spätzle", "url": "https://rezepte.example.org/rezept/41" },
  "minutes": 65
}
```

### Status

Nur Zahlen und Zeiten. Was genau nicht stimmt, steht unter *Verwaltung → Übersicht*. `problems` ist dieselbe Zahl wie dort in
der Navigation, `review` zählt noch ungeprüfte Rezepte, `failed` fehlgeschlagene Erkennungen.

`last_at` kennt nur das [nächtliche Backup in der App](backup.md). Sichert stattdessen der Container `backup`, ist `nightly`
gleich `false` und `last_at` gleich `null`: Dessen Ordner sieht die App nicht. `last_download_at` ist das zuletzt von Hand
heruntergeladene Backup.

```json
{
  "now": "2026-12-23T17:20:00.000Z",
  "version": "1.6.15",
  "problems": 0,
  "recipes": { "total": 182, "review": 3, "failed": 0 },
  "backup": {
    "nightly": true,
    "last_at": "2026-12-23T03:30:04.000Z",
    "failed": false,
    "last_download_at": null
  }
}
```

Neue Felder können jederzeit dazukommen. Alles andere bekommt eine neue Fassung unter `/api/v2/`.

## Fehler

Fehler kommen immer als JSON, z. B. `{ "error": { "code": "unauthorized", "message": "…" } }`.

| Status | Bedeutung |
|---|---|
| `400` | Zeitraum ungültig oder länger als 92 Tage |
| `401` | Token fehlt, ist falsch oder widerrufen |
| `403` | das Token darf diesen Bereich nicht lesen |
| `404` | Schnittstelle oder Funktion ausgeschaltet, oder Adresse unbekannt |
| `405` | nur Lesen ist erlaubt (`GET`) |
| `429` | mehr als 120 Anfragen pro Minute mit einem Token, oder zu viele falsche Tokens (15 Minuten warten) |

## Home Assistant

Am einfachsten mit der [eigenen Integration](https://github.com/asautermeister/rezeptkiste-homeassistant): Kalender, Sensoren und
Ereignisse ohne YAML. Koch-Timer zeigt sie ab Version 0.3.0.

Ohne sie geht es mit der eingebauten [REST-Integration](https://www.home-assistant.io/integrations/rest/), geprüft mit Home Assistant
2026.11 und 2026.12. In die `secrets.yaml`:

```yaml
rezeptkiste_token: "Bearer rezeptkiste_…"
```

In die `configuration.yaml`, mit deiner Adresse:

```yaml
rest:
  - resource: https://rezepte.example.org/api/v1/wochenplan
    headers:
      Authorization: !secret rezeptkiste_token
    scan_interval: 900
    sensor:
      - name: Heute geplant
        availability: "{{ value_json.days is defined }}"
        value_template: "{{ value_json.days[0].entries | map(attribute='recipe.title') | join(', ') | truncate(250) or 'nichts' }}"
  - resource: https://rezepte.example.org/api/v1/timer
    headers:
      Authorization: !secret rezeptkiste_token
    scan_interval: 30
    sensor:
      - name: Backphase
        availability: "{{ value_json.timers is defined }}"
        value_template: "{{ value_json.timers | selectattr('kind', 'eq', 'bake') | map(attribute='label') | first | default('keine') }}"
        json_attributes:
          - timers
  - resource: https://rezepte.example.org/api/v1/einkaufsliste
    headers:
      Authorization: !secret rezeptkiste_token
    scan_interval: 300
    sensor:
      - name: Offene Einkäufe
        availability: "{{ value_json.list is defined }}"
        value_template: "{{ value_json.list.open if value_json.list else 0 }}"
  - resource: https://rezepte.example.org/api/v1/vorschlag
    headers:
      Authorization: !secret rezeptkiste_token
    scan_interval: 86400
    sensor:
      - name: Rezeptvorschlag
        availability: "{{ value_json.recipe is defined }}"
        value_template: "{{ value_json.recipe.title | truncate(250) if value_json.recipe else 'nichts gefunden' }}"
        json_attributes:
          - recipe
          - minutes
  - resource: https://rezepte.example.org/api/v1/status
    headers:
      Authorization: !secret rezeptkiste_token
    scan_interval: 1800
    sensor:
      - name: Rezeptkiste Probleme
        availability: "{{ value_json.problems is defined }}"
        value_template: "{{ value_json.problems }}"
        json_attributes:
          - recipes
          - backup
```

Durch die Zeilen mit `availability` zeigen die Sensoren „nicht verfügbar“, wenn das Token nicht mehr gilt oder die Funktion
ausgeschaltet ist. Ohne sie stünde dort „keine“ oder 0, als wäre alles in Ordnung.

Einen neuen Vorschlag holt ein Knopf mit der Aktion `homeassistant.update_entity` auf den Sensor *Rezeptvorschlag*.
Home Assistant fragt dabei höchstens etwa alle 10 Sekunden nach, auch wenn jemand öfter drückt.

## Sicherheit

Was du beachten solltest:

- **HTTPS verwenden.** Ohne lässt sich das Token im Netz mitlesen. Die Seite *Schnittstelle* warnt dann.
- **Ein Token pro Programm, nur mit den nötigen Bereichen.** Ein Wandtablet für den Wochenplan braucht keine
  Backvorgänge mit Namen.
- **Token wie ein Passwort behandeln.** Home Assistant speichert Zugangsdaten auf seinem Gerät und in seinen Backups.
  Geht eins davon verloren, das Token hier widerrufen. In YAML gehört es in die `secrets.yaml`.
- **Home Assistant aktuell halten.** 2026 wurden dort Lücken geschlossen, bei denen Namen von Entitäten in Diagrammen und
  Karten als Code ausgeführt wurden.

Wie die Schnittstelle geschützt ist:

| Angriff | Schutz |
|---|---|
| Token erraten | 256 Bit Zufall; nach 20 falschen Tokens ist die Adresse 15 Minuten gesperrt (IPv6: das ganze /64-Netz). Gültige Tokens kommen weiter durch, damit niemand Home Assistant aussperren kann. |
| Datenbank oder Backup gestohlen | gespeichert ist nur der Hash |
| Token steht in Protokollen oder Verlauf | wird nur im Kopf `Authorization` angenommen, nie in der Adresse. Das Log nennt nur Namen von Tokens. |
| Token versehentlich veröffentlicht | der Anfang `rezeptkiste_` macht es auffindbar; Widerrufen wirkt sofort |
| Zu viele Rechte | nur lesen, Bereiche pro Token; Adressen ohne festgelegten Bereich sind nicht erreichbar |
| Früherer Admin behält Zugang | wird die Person gesperrt oder ist kein Admin mehr, gelten ihre Tokens nicht |
| Widerrufenes Token kommt mit altem Backup zurück | nach dem Einspielen gelten nur Tokens weiter, die bis dahin auf diesem Server gültig waren. Nach einem Umzug legst du neue an. |
| Fremde Webseite fragt über deinen Browser ab (CSRF, CORS, DNS-Rebinding) | Browser-Anmeldungen gelten hier nicht, andere Webseiten bekommen keine Freigabe |
| Überlastung | höchstens 120 Anfragen pro Minute und Token, 20 Tokens insgesamt |

Texte wie Rezepttitel kommen unverändert als reiner Text. Programme müssen sie wie fremde Eingaben behandeln und beim
Anzeigen als HTML maskieren.
