# Zutatenliste – Austauschformat und Ziele

Die Seite **Einkaufsliste** (`/einkaufsliste`) fasst die Zutaten aller Rezepte im Wochenplan für einen Zeitraum
zusammen, oder die einzeln gewählter Rezepte (`/einkaufsliste?rezept=41&portionen=6&rezept=12&portionen=`, höchstens 20;
Portionen leer = wie im Rezept). `from` und `to` sind dann `null`. Was man zu Hause abhakt, fällt weg; der Rest wird zu einer **standardisierten Zutatenliste**, die an
ein beliebiges Ziel geht. Jedes Ziel bekommt dieselbe Liste.

## Format (`rezeptkiste/zutatenliste`, Version 1)

Definiert und geprüft in [`src/lib/ingredient-list.ts`](../src/lib/ingredient-list.ts) (zod-Schema
`IngredientListSchema`). Änderungen am Format nur mit neuer `version`.

```json
{
  "format": "rezeptkiste/zutatenliste",
  "version": 1,
  "title": "Einkaufsliste Di., 22. Dez. – Mo., 28. Dez.",
  "lang": "de",
  "from": "2026-12-22",
  "to": "2026-12-28",
  "items": [
    {
      "name": "Knoblauch",
      "quantity": 2,
      "quantity_max": 3,
      "unit": "clove",
      "unit_label": "Zehen",
      "text": "2–3 Zehen Knoblauch",
      "as_needed": false,
      "pantry": false,
      "recipes": ["Tomatensoße"]
    }
  ]
}
```

| Feld | Bedeutung |
|---|---|
| `name` | Zutat, wie im Rezept |
| `quantity`, `quantity_max` | Menge als Zahl, bei Spannen („2–3“) die Obergrenze; `null` = keine Menge |
| `unit` | sprachneutraler Einheiten-Code aus [`units.ts`](../src/lib/units.ts) (`g`, `ml`, `tbsp`, `piece` …); `null` = keine Einheit |
| `unit_label` | Einheit in der Sprache der Liste (`lang`) |
| `text` | fertige Zeile zum Anzeigen – für Ziele, die nur Text kennen |
| `as_needed` | zusätzlich „nach Bedarf“ (ein Rezept nennt keine Menge) |
| `pantry` | Grundzutat (Salz, Öl, Mehl …) |
| `recipes` | Rezepte, für die die Zutat gebraucht wird |

Masse und Volumen sind bereits zusammengezählt und in handliche Einheiten umgerechnet (1500 g → 1,5 kg).

## Ziele

**Im Browser** (keine Einrichtung nötig, in `src/routes/einkaufsliste/+page.svelte`):

- **Teilen …** – Teilen-Menü des Geräts (nur wo verfügbar, v. a. am Handy): eine Zutat pro Zeile, passt in
  fast jede Einkaufslisten-App, Notizen oder Messenger.
- **Als Text kopieren** – dieselben Zeilen in die Zwischenablage.
- **Als Datei (JSON)** – die Liste im obigen Format zum Weiterverarbeiten.

**Auf dem Server** (in [`src/lib/server/shopping-targets.ts`](../src/lib/server/shopping-targets.ts)):

- **Als Einkaufsliste speichern** – eigene Liste der Rezeptkiste, beim Einkaufen abhaken. Neu anlegen oder an eine
  vorhandene anhängen; dabei wird nichts zusammengezählt, die Zeilen kommen ans Ende.

### Neue Anbindung einbauen

Eine Anbindung an eine Einkaufslisten-App mit API (z. B. Mealie, Home Assistant, Bring!) ist ein Objekt nach
`ShoppingTarget` in `shopping-targets.ts`:

```ts
const beispiel: ShoppingTarget = {
	id: 'beispiel',                       // Kennung im Formular
	label: 'shop.toBeispiel',             // Beschriftung, Text in de.ts und en.ts
	available: () => Boolean(config.beispiel), // nur anzeigen, wenn eingerichtet
	async send(list, ctx) {
		// list ist bereits geprüft (IngredientListSchema)
		await fetch(/* … */);
		return { ok: true, message: 'shop.sentBeispiel' };
	}
};
```

Dann in `TARGETS` eintragen. Zugangsdaten (Adresse, Token) kommen in die Einstellungen
(`settings-schema.ts`, Verwaltung → Einstellungen), nie ins Repo. Fehler gibt `send` als
`{ ok: false, message }` zurück; die Meldung erscheint unter den Knöpfen.
