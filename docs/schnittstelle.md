# Schnittstelle

[← Zurück zur Übersicht](../README.md)

Über `/api/v1/` können andere Programme aus der Rezeptkiste lesen. Gedacht ist sie vor allem für Home Assistant.
**Stand jetzt ist nur das Grundgerüst da:** Zugriffstokens und eine Adresse mit den Grunddaten. Wochenplan,
Backvorgänge und Einkaufsliste folgen, danach eine eigene Integration für Home Assistant.

## Einschalten

1. *Verwaltung → Funktionen → Schnittstelle für andere Programme* einschalten (oder `FEATURE_API=1`)
2. Unter *Verwaltung → Schnittstelle* ein Token anlegen, am besten eins pro Programm. Es wird nur einmal angezeigt.

Für jedes Token legst du fest, was es lesen darf: Wochenplan, neueste Einkaufsliste, laufende Backvorgänge. Bei den
Backvorgängen sind es die **aller Personen, mit Namen**. In der App selbst sieht weiterhin jede Person nur die eigenen.
Die Bereiche lassen sich nachträglich nicht ändern; dafür legst du ein neues Token an.

## Anfragen

Das Token gehört in den Kopf der Anfrage, nie in die Adresse:

```bash
curl -H "Authorization: Bearer rezeptkiste_…" https://rezepte.example.org/api/v1/info
```

| Adresse | Inhalt |
|---|---|
| `GET /api/v1/info` | feste Kennung der Installation, Version der App und der Schnittstelle, freigegebene Bereiche, eingeschaltete Funktionen |

```json
{
  "installation_id": "0f0c6a52-…",
  "name": "Rezeptkiste",
  "version": "1.6.4",
  "api_version": 1,
  "now": "2026-12-23T17:20:00.000Z",
  "scopes": ["wochenplan", "backen"],
  "features": { "backen": true, "wochenplan": true, "einkaufsliste": false }
}
```

Neue Felder können jederzeit dazukommen. Alles andere bekommt eine neue Fassung unter `/api/v2/`.

## Fehler

Fehler kommen immer als JSON, z. B. `{ "error": { "code": "unauthorized", "message": "…" } }`.

| Status | Bedeutung |
|---|---|
| `401` | Token fehlt, ist falsch oder widerrufen |
| `403` | das Token darf diesen Bereich nicht lesen |
| `404` | Schnittstelle oder Funktion ausgeschaltet, oder Adresse unbekannt |
| `405` | nur Lesen ist erlaubt (`GET`) |
| `429` | mehr als 120 Anfragen pro Minute mit einem Token, oder zu viele falsche Tokens (15 Minuten warten) |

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
