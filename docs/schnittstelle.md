# Schnittstelle

[← Zurück zur Übersicht](../README.md)

Über `/api/v1/` können andere Programme aus der Rezeptkiste lesen. Gedacht ist sie vor allem für Home Assistant.
**Stand jetzt ist nur das Grundgerüst da:** Zugriffstokens und eine Adresse mit den Grunddaten. Wochenplan,
Backvorgänge und Einkaufsliste folgen, danach eine eigene Integration für Home Assistant.

## Einschalten

1. *Verwaltung → Funktionen → Schnittstelle für andere Programme* einschalten (oder `FEATURE_API=1`)
2. Unter *Verwaltung → Schnittstelle* ein Token anlegen, am besten eins pro Programm. Es wird nur einmal angezeigt.

Ein Token gilt für den ganzen Haushalt, nicht für eine Person. Sobald es die Backvorgänge gibt, sieht man damit die
aller Personen, mit Namen. In der App selbst sieht weiterhin jede Person nur die eigenen.

## Anfragen

Das Token gehört in den Kopf der Anfrage, nie in die Adresse:

```bash
curl -H "Authorization: Bearer rk_…" https://rezepte.example.org/api/v1/info
```

| Adresse | Inhalt |
|---|---|
| `GET /api/v1/info` | feste Kennung der Installation, Version der App und der Schnittstelle, eingeschaltete Funktionen |

```json
{
  "installation_id": "0f0c6a52-…",
  "name": "Rezeptkiste",
  "version": "1.6.3",
  "api_version": 1,
  "now": "2026-12-23T17:20:00.000Z",
  "features": { "backen": true, "wochenplan": true, "einkaufsliste": false }
}
```

Neue Felder können jederzeit dazukommen. Alles andere bekommt eine neue Fassung unter `/api/v2/`.

## Fehler

Fehler kommen immer als JSON, z. B. `{ "error": { "code": "unauthorized", "message": "…" } }`.

| Status | Bedeutung |
|---|---|
| `401` | Token fehlt, ist falsch oder widerrufen |
| `404` | Schnittstelle ausgeschaltet oder Adresse unbekannt |
| `405` | nur Lesen ist erlaubt (`GET`) |
| `429` | mehr als 120 Anfragen pro Minute mit einem Token, oder zu viele falsche Tokens (15 Minuten warten) |

## Sicherheit

- Gespeichert wird nur der Hash eines Tokens. Widerrufen wirkt sofort.
- Tokens gelten nur unter `/api/`, nicht für die Oberfläche. Eine Anmeldung im Browser gilt umgekehrt dort nicht.
- Nach dem Einspielen eines Backups gelten nur Tokens weiter, die bis dahin auf diesem Server gültig waren. So kommt
  kein widerrufenes zurück. Nach dem Umzug auf einen neuen Server legst du neue an.
- Über das Internet nur mit HTTPS verwenden, sonst kann das Token mitgelesen werden.
