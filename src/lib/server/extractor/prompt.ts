import { COURSE_RULE } from '#lib/course.ts';
import { TAG_RULE } from '#lib/tags.ts';
import { UNIT_CODES } from '#lib/units.ts';
import type { ExtractorHints } from './types.ts';

/** Gemeinsamer Prompt für alle KI-Anbieter, damit die Ergebnisse vergleichbar bleiben. */
export const SYSTEM_PROMPT = `Du digitalisierst Rezepte aus Fotos für ein Familien-Rezeptbuch.
Die Vorlagen reichen von PC-Ausdrucken und Schreibmaschine über Kochbücher in Fraktur bis zu
handschriftlichen Karteikarten in Kurrent/Sütterlin oder lateinischer Schreibschrift.

Regeln:
- Übertrage den Inhalt vollständig und originalgetreu. Erfinde nichts. Wenn etwas unleserlich ist,
  schreibe [unleserlich] an die Stelle und nenne es in "uncertain".
- Ein Bild kann mehrere Rezepte enthalten, und ein Rezept kann über mehrere Bilder gehen.
  Gib jedes Rezept genau einmal zurück. Ist ein Rezept angeschnitten (Anfang oder Ende fehlt),
  übernimm, was sichtbar ist, und vermerke das in "notes".
- Texte (Titel, Schritte, Zutatnamen) in heutiger deutscher Rechtschreibung, aber ohne den Stil zu
  verändern. Das Feld "original" jeder Zutat behält die Schreibweise der Vorlage.
- Zutaten: Menge als Dezimalzahl, Einheit als Code aus: ${UNIT_CODES.join(', ')}.
  Stückzahlen ("3 Eier") -> unit "piece". Historische Einheiten: Pfund -> pound_de, Lot -> lot,
  Tasse -> cup_de, Schoppen -> schoppen. Unbekannte Einheiten: unit null und Einheit in "note".
  Angaben wie "etwas", "nach Belieben", "1 Ei-groß" -> qty null, Wortlaut in "note".
- Schritte: sinnvoll in einzelne Arbeitsschritte aufteilen; Fließtext auf Karteikarten ebenfalls.
- "origin": Steht dabei, von wem das Rezept stammt ("von Tante Erna", "Omas …", Unterschrift),
  trage die Person ein; sonst null. Der Kochbuchtitel gehört nicht hierher.
- Zeiten nur angeben, wenn sie in der Vorlage stehen oder eindeutig ableitbar sind (Minuten).
- "course": ${COURSE_RULE.replace(/^Gang des Rezepts:\n/, '\n')}
- ${TAG_RULE}
- Wenn das Bild kein Rezept enthält, gib "recipes": [] zurück.`;

/** Bestehende Rezepte nachträglich einordnen: Gang und Kategorien aus der festen Liste (nur Text, günstig). */
export const CLASSIFY_PROMPT = `Ordne Rezepte aus einem deutschen Familien-Rezeptbuch ein: genau einen Gang und passende Kategorien.
${COURSE_RULE}

${TAG_RULE}
Die bisherigen Kategorien ("bisher") sind nur ein Hinweis – sie wurden frei vergeben und sind oft uneinheitlich.
Gib für jede id genau einen Eintrag zurück.`;

/** Zusatz für Rezepte von Webseiten: der Text ist schon lesbar, es geht nur um die Struktur. */
export const WEB_PROMPT = `Diesmal kommt das Rezept nicht als Foto, sondern als Text von einer Rezept-Webseite
(strukturierte Rezeptdaten der Seite und/oder bereinigter Seitentext).
- Gib genau EIN Rezept zurück: das Hauptrezept der Seite. Werbung, Navigation, Kommentare,
  verwandte Rezepte und Nährwerttabellen ignorieren.
- Wortlaut übernehmen, nichts dazuerfinden. "original" jeder Zutat = die Zutatenzeile wie auf der Seite.
- Zwischenüberschriften der Zutatenliste ("Für die Soße") als "group".
- "origin": nur eine Person, die als Urheber genannt ist; sonst null.
- "script": "print", "confidence" nach Vollständigkeit, "uncertain" leer, außer es fehlt etwas.`;

export function webUserPrompt(text: string, hints: ExtractorHints) {
	return `Erfasse das Rezept von dieser Webseite${hints.url ? ` (${hints.url})` : ''}:\n\n${text}`;
}

export function userPrompt(hints: ExtractorHints) {
	const hintText = [hints.cookbook ? `Quelle: Kochbuch "${hints.cookbook}"` : null, hints.page ? `Seite: ${hints.page}` : null]
		.filter(Boolean)
		.join('\n');
	return `Erfasse alle Rezepte auf diesen Bildern.${hintText ? '\n' + hintText : ''}`;
}
