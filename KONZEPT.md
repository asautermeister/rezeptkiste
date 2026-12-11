# Konzept: Rezeptkiste

> Familien-Rezeptbuch zum Selbsthosten.

## 1. Ziel

Eine selbst gehostete Webapp für Familie und Freunde (5–20 Personen, < 1000 Rezepte).
Hauptzweck: **alte Kochbücher und Rezeptkarten digitalisieren.** Man fotografiert eine Seite,
die App liest das Rezept per KI aus und speichert es in einem einheitlichen, übersetzbaren
und umrechenbaren Format. Die Originalfotos bleiben immer erhalten und lassen sich ansehen.

## 2. Getroffene Entscheidungen

| Thema | Entscheidung |
|---|---|
| Texterkennung | Gemini API mit eigenem Key (Standard), alternativ Claude API; austauschbar per `EXTRACTOR` |
| Vorlagen | alles von PC-Ausdruck über Fraktur bis Sütterlin-Handschrift |
| Hosting | Docker-Container hinter einem Reverse Proxy (z. B. Caddy) |
| Zugang (MVP) | ein gemeinsames Passwort für alle, später eigene Benutzerkonten |
| Sichtbarkeit | alle sehen alle Rezepte |
| Sprache | Oberfläche und Rezepte auf Deutsch, Übersetzung eingeplant, die Struktur ist mehrsprachig |
| Einheiten | sprachneutral gespeichert, umrechenbar |
| Datenbestand | kein Import; Quelle sind alte Kochbücher |
| Datenbank | SQLite (eine Datei, einfaches Backup) |
| Betrieb | fertiges Image (ghcr.io, amd64/arm64) per Docker Compose; alternativ aus dem Quellcode bauen |
| Backup | eigener Backup-Container (DB-Snapshot + Fotos, nächtlich) |

## 3. Kernabläufe

### 3.1 Einzelnes Rezept erfassen
1. „Neues Rezept“ → Kamera bzw. Galerie öffnen, ein oder mehrere Fotos aufnehmen
   (Doppelseite, Vorder- und Rückseite einer Karte).
2. Upload → das Rezept bekommt den Status `in Verarbeitung`, die KI-Erkennung läuft im Hintergrund.
3. Prüfansicht: der erkannte Entwurf steht neben dem Originalfoto (am Handy umschaltbar).
   Man korrigiert und speichert, der Status wechselt auf `fertig`.

### 3.2 Kochbuch digitalisieren (Stapelmodus)
1. „Kochbuch erfassen“ → Buch anlegen (Titel, Autor, Jahr, Coverfoto).
2. Viele Seiten nacheinander fotografieren, optional mit Seitenzahl.
3. Die Erkennung läuft als Stapel. Eine Seite kann **mehrere Rezepte** enthalten, und ein Rezept
   kann über **mehrere Seiten** gehen. Beides wird unterstützt: Fotos und Rezepte stehen in einer n:m-Beziehung.
4. Die Ergebnisse landen in einer Liste „zu prüfen“ und werden nach und nach freigegeben.

Massenimporte können über die Batch-API laufen. Sie ist 50 % günstiger, das Ergebnis kommt dafür
nicht sofort, sondern innerhalb von Minuten bis Stunden.

### 3.3 Nutzen
- Liste mit Suche (Volltext über Titel, Zutaten, Schritte), Filter nach Gang, Kategorien (in Gruppen), „Rezept von“, Erfasser und Status ✅
- Restekiste: „Ich habe noch …“ → passende eigene Rezepte, sortiert nach verwendeten Zutaten und dem, was fehlt (ohne KI) ✅
- Detailansicht: Rezept, Portionsrechner, Einheitensystem wählbar, Originalfoto(s) per Tap
- Kochmodus: Bildschirm bleibt an, große Schrift, Schritt für Schritt
- Rezept bearbeiten (jeder darf), ein Foto vom fertigen Gericht ergänzen
- Rezept von einer Webseite übernehmen ✅: Link einfügen oder am Handy über „Teilen“. Die Seite wird
  serverseitig geladen (nur öffentliche Adressen), schema.org-Rezeptdaten bzw. Seitentext gehen als Text
  an die KI (gleiches Schema wie bei Fotos), das Bild wird Gericht-Foto, der Link bleibt als Quelle

## 4. Datenmodell

```
cookbooks        id, title, author, year, cover_photo_id, notes
photos           id, sha256, path, width, height, mime, kind(original|dish|cover),
                 cookbook_id?, page?, uploaded_by, created_at
recipes          id, slug, status(processing|review|ready|error), original_lang,
                 servings_qty, servings_unit, prep_min, cook_min, rest_min,
                 cookbook_id?, source_text, origin („Rezept von“), dish_photo_id?,
                 course? (hauptgericht|vorspeise|suppe|salat|beilage|nachspeise|gebaeck|sonstiges),
                 created_by(_id), updated_by(_id), created_at, updated_at
persons          id, name, last_seen_at, password_hash?, role(admin|member),
                 disabled, session_version            (Konten; ohne Passwort = alter Anzeigename)
recipe_photos    recipe_id, photo_id, position          (n:m)
recipe_content   recipe_id, lang, is_original, title, description,
                 ingredients(JSON), steps(JSON), notes,
                 translated_by(human|model), source_hash, updated_at
tags             id, key ; tag_labels(tag_id, lang, label) ; recipe_tags
                 (feste Liste in Gruppen: src/lib/tags.ts; recipes.tags_version = nach welcher Liste eingeordnet)
jobs             id, type(extract|translate), status, provider, model,
                 input_ref, result(JSON), error, tokens_in, tokens_out, created_at
invites          id, code_hash, kind(invite|reset), name?, person_id?, created_by_id,
                 created_at, expires_at, used_at?, used_by_id?, revoked_at?
settings         key, value                       (z. B. shared_login on|off)
```

**Mehrsprachigkeit:** Sprachabhängige Texte liegen in `recipe_content`, eine Zeile pro Sprache.
Mengen, Einheiten, Zeiten und Portionen sind sprachneutral und hängen am Rezept bzw. an der Zutat.
Eine Übersetzung merkt sich, aus welchem Stand des Originals sie entstanden ist (`source_hash`).
Ändert sich das Original, wird die Übersetzung als veraltet markiert.

### 4.1 Zutaten-Format

```json
{
  "group": "Für den Teig",
  "qty": 250, "qty_max": null,
  "unit": "g",
  "item": "Mehl",
  "note": "Type 405",
  "original": "1/2 Pfund Mehl (405)"
}
```

- `unit` ist ein **sprachneutraler Code** aus einer festen Liste, z. B. `g kg ml l tsp tbsp cup piece
  pinch knife_tip bunch can packet` sowie historische Einheiten wie `pound_de` (500 g),
  `lot` (≈ 16 g) und `cup_de` (Tasse, ≈ 150 ml).
- `original` hält den Wortlaut aus dem Buch fest. Das ist bei alten Kochbüchern wichtig, weil man
  dort nachvollziehen will, was ursprünglich dastand.
- Die Anzeige übersetzt den Code in die gewählte Sprache und rechnet auf Wunsch um:
  metrisch, US oder Original. Masse und Volumen werden jeweils untereinander umgerechnet.
  Volumen ↔ Masse gibt es nur, wo eine Dichte hinterlegt ist (später, optional).
- Mengen ohne Zahl wie „etwas Salz“ oder „nach Belieben“ haben `qty: null` und werden beim
  Umrechnen der Portionen nicht skaliert.

## 5. KI-Erkennung (austauschbar)

```ts
interface RecipeExtractor {
  extract(images: Image[], hints: { lang?: string; cookbook?: string }): Promise<ExtractedRecipe[]>;
}
interface RecipeTranslator {
  translate(content: RecipeContent, targetLang: string): Promise<RecipeContent>;
}
```

- **Implementiert:** `GeminiExtractor` (Standard, REST ohne SDK, Fallback-Modelle bei Überlastung) und `ClaudeExtractor`. Bilder und ein festes JSON-Schema gehen per Structured
  Outputs an die API, die Antwort wird gegen das Schema validiert. Das Modell gibt ein Array zurück,
  weil eine Seite mehrere Rezepte enthalten kann. Fraktur, alte Rechtschreibung und alte Einheiten
  sind im Prompt berücksichtigt.
- Beide nutzen denselben Prompt (`prompt.ts`) und dasselbe Schema; die Antwort wird mit zod geprüft.
- **Später möglich:** `OllamaExtractor` (lokal), `TesseractExtractor`
- Gewählt wird per Konfiguration (`EXTRACTOR=claude`, `EXTRACTOR_MODEL=…`). Rohantworten, Modell
  und Token-Verbrauch werden im `jobs`-Eintrag gespeichert. So bleiben die Kosten nachvollziehbar,
  und man kann später mit einem anderen Anbieter neu erkennen lassen.
- Die Übersetzung läuft über dieselbe Schnittstellenidee mit eigenem Anbieter.

## 6. Zugang und Sicherheit

**MVP:** ein gemeinsames Passwort (als Hash in der Konfiguration).
- Beim ersten Login gibt man einen Anzeigenamen ein („Anna“). Er wird im Session-Cookie gespeichert,
  damit „erstellt von“ auch ohne Benutzerkonten funktioniert.
- Lange Sessions (z. B. 180 Tage), Cookies `HttpOnly`, `Secure` und `SameSite=Lax`
- Login mit Rate-Limit, `X-Robots-Tag: noindex`; alle Seiten und Bilder sind nur mit Session erreichbar.

**Später:** Benutzerkonten mit Einladungslinks, Rollen Admin und Mitglied. Die Anzeigenamen aus dem
MVP lassen sich dann Konten zuordnen.

## 7. Technik

- **App:** SvelteKit (TypeScript, Node-Adapter), Frontend und Backend in einer App, als PWA installierbar
- **DB:** SQLite (better-sqlite3) mit FTS5-Volltextsuche, schlanke SQL-Migrationen im Code (`user_version`)
- **Bilder:** `sharp`. Das Original wird gespeichert, Thumbnails und Anzeigeversionen als WebP erzeugt.
  Die Ausrichtung wird aus EXIF übernommen, danach werden EXIF/GPS-Daten aus den Anzeigeversionen entfernt.
- **Hintergrundjobs:** eine einfache, SQLite-basierte Job-Tabelle mit einem Worker im selben Prozess.
  Für diese Größenordnung reicht das, ein Redis o. ä. ist nicht nötig.
- **KI:** offizielles Anthropic TypeScript SDK; `EXTRACTOR=mock` für Tests ohne API-Key
- **Deployment:** ein Container, ein Volume `/data` (DB und Fotos), davor ein Reverse Proxy für HTTPS;
  siehe `compose.yaml` (hinter vorhandenem Webserver), `examples/docker-compose.yml` (mit Caddy-Container)
  und `.env.example`. Das Image baut eine GitHub Action
  (`.github/workflows/image.yml`) für amd64 und arm64.
- **Backup:** Container `backup` mit nächtlichem `sqlite3 .backup` und inkrementeller Fotokopie; Offsite-Spiegelung (restic/rclone) als nächster Schritt

## 8. Ausbaustufen

| Stufe | Umfang |
|---|---|
| **MVP** ✅ | Passwort-Login mit Anzeigename, Foto-Upload (Kamera), KI-Erkennung inkl. mehrerer Rezepte pro Seite, Prüfen/Bearbeiten, Liste und Suche, Detailansicht mit Originalfotos, Portionsrechner, Umrechnung metrisch, Docker-Deployment, Backup |
| **2** | „Rezept von“ ✅, Foto vom Gericht ✅, Filter ✅, Restekiste ✅, „Was koche ich heute?“ (Würfel über Hauptgerichte, Filter vegetarisch/schnell) ✅, Kochmodus light ✅; Kochbücher und Stapelmodus (Batch-API), Kochmodus |
| **3** | Benutzerkonten und Einladungen ✅ (Einmal-Codes, Passwort-Reset, Admin/Mitglied); Übersetzung (Sprachumschalter), Favoriten, Kommentare |
| **später** | lokaler KI-Anbieter, PDF-Export ✅, Einkaufsliste |

## 9. Offene Punkte

- Offsite-Spiegelung der Backups (NAS, Cloud-Speicher) – bisher Sache der jeweiligen Installation
