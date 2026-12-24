# Rezepte als JSON-Datei

[← Zurück zur Übersicht](../README.md)

Viele Rezepte auf einmal übernehmen oder weitergeben, z. B. aus einer anderen App, mit einem eigenen Skript oder zwischen
zwei Rezeptkisten. Ohne KI und ohne Kosten. Die Funktion ist anfangs aus: *Verwaltung → Funktionen → Rezepte als
JSON-Datei* (oder `FEATURE_JSON=1`). Danach steht sie unter *Verwaltung → Daten & Backup*.

## Ablauf

1. **Vorlage herunterladen** und mit eigenen Rezepten füllen.
2. **Datei prüfen:** Die App zeigt, welche Rezepte neu sind, welche es dem Titel nach schon gibt und was nicht passt.
   Gespeichert wird dabei nichts.
3. **Übernehmen:** Alle neuen Rezepte kommen in einem Schritt dazu und gelten als fertig. Vorhandene bleiben unverändert.

Höchstens 10 MB und 5000 Rezepte pro Datei. **Alle Rezepte exportieren** liefert dasselbe Format, jeweils in der
Originalsprache. Fotos, Übersetzungen, die [importierte Fassung](funktionen.md#rezepte-erfassen) und Konten sind nicht enthalten. Für einen Umzug ist das
[Backup](backup.md) der richtige Weg.

## Format (`rezeptkiste/rezepte`, Version 2)

Definiert und geprüft in [`src/lib/recipe-file.ts`](../src/lib/recipe-file.ts) (zod-Schema `RecipeFileSchema`).
Änderungen am Format nur mit neuer `version`. Dateien der Version 1 lassen sich weiter importieren. Neu in Version 2 sind
`original` bei den Zutaten und jede Sprache als `lang`.

```json
{
  "format": "rezeptkiste/rezepte",
  "version": 2,
  "recipes": [
    {
      "title": "Kürbissuppe mit Ingwer",
      "lang": "de",
      "description": "Wärmt an kalten Tagen.",
      "servings": { "quantity": 4, "unit": "Portionen" },
      "prep_min": 15,
      "cook_min": 25,
      "rest_min": null,
      "origin": "Oma Hilde",
      "source": "Omas Karteikasten",
      "source_url": null,
      "course": "suppe",
      "tags": ["vegetarisch", "Herbst"],
      "ingredients": [
        { "group": null, "quantity": 750, "quantity_max": null, "unit": "ml", "name": "Gemüsebrühe", "note": null, "original": "¾ l Gemüsebrühe" }
      ],
      "steps": ["Kürbis würfeln.", "20 Minuten kochen."],
      "notes": null
    }
  ]
}
```

Pflicht ist beim Rezept nur `title`, bei einer Zutat nur `name`. Alles andere darf fehlen oder `null` sein. Felder, die
es nicht gibt, meldet die Prüfung, damit Tippfehler auffallen.

| Feld | Bedeutung |
|---|---|
| `title` | Name des Rezepts; daran erkennt der Import, ob es das Rezept schon gibt (Groß- und Kleinschreibung egal) |
| `lang` | Sprache der Texte als Kürzel, z. B. `de`, `en` oder `pl`; ohne Angabe die erste eingestellte Rezeptsprache |
| `servings` | Menge und Einheit, z. B. 4 Portionen oder 1 Springform |
| `prep_min`, `cook_min`, `rest_min` | Vorbereitung, Garen und Ruhen in Minuten |
| `origin` | von wem das Rezept stammt |
| `source`, `source_url` | Fundstelle als Text und als Link (`http://` oder `https://`) |
| `course` | Gang: `hauptgericht`, `vorspeise`, `suppe`, `salat`, `beilage`, `nachspeise`, `gebaeck`, `sonstiges` |
| `tags` | [Kategorien](funktionen.md#kategorien) und freie Schlagwörter |
| `ingredients` | `quantity` als Zahl, bei Spannen („2–3“) mit `quantity_max`; `group` ist eine Zwischenüberschrift |
| `ingredients` → `original` | Wortlaut der Zeile in der Vorlage, z. B. „½ Pfd. Butter“ |
| `steps` | Zubereitung, ein Text pro Schritt |
| `notes` | Anmerkungen |

**Einheiten (`unit`):** `g`, `kg`, `mg`, `pound_de` (Pfund), `lot` (Lot), `lb`, `oz`, `ml`, `cl`, `dl`, `l`, `schoppen` (Schoppen), `tsp` (TL), `tbsp` (EL), `cup` (Cup), `cup_de` (Tasse), `glass` (Glas), `fl_oz` (fl oz), `piece` (Stück), `pinch` (Prise), `knife_tip` (Msp.), `dash` (Schuss), `drop` (Tropfen), `bunch` (Bund), `sprig` (Zweig), `slice` (Scheibe), `clove` (Zehe), `can` (Dose), `packet` (Päckchen), `cube` (Würfel), `handful` (Handvoll), `head` (Kopf), `stick` (Stange), `sheet` (Blatt).
Übliche Schreibweisen wie „EL“ oder „Zehen“ gehen auch. Was die Rezeptkiste nicht kennt, steht danach als Notiz an der Zutat.
