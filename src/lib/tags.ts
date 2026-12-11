/**
 * Feste Kategorien in Gruppen – damit die Filter überschaubar bleiben und die KI nicht für jedes
 * Rezept neue Wörter erfindet. Freie Schlagwörter („Omas Liebling“, „Gyoza“) bleiben erlaubt,
 * erscheinen aber nur unter „Weitere“.
 *
 * Der Gang (Hauptgericht, Suppe …) ist ein eigenes Feld (course.ts), „schnell“ ergibt sich aus den
 * Zeiten – beides wird deshalb nicht als Kategorie gespeichert.
 */
export interface TagGroup {
	key: string;
	label: string;
	/** Kategorie -> Synonyme (Groß-/Kleinschreibung egal) */
	tags: Record<string, string[]>;
}

export const TAG_GROUPS: TagGroup[] = [
	{
		key: 'ernaehrung',
		label: 'Ernährung',
		tags: {
			vegetarisch: ['veggie', 'fleischlos', 'ohne Fleisch'],
			vegan: [],
			glutenfrei: [],
			laktosefrei: [],
			'low carb': ['lowcarb', 'low-carb', 'kohlenhydratarm', 'keto']
		}
	},
	{
		key: 'kueche',
		label: 'Küche',
		tags: {
			deutsch: ['deutsche Küche', 'Hausmannskost'],
			fränkisch: ['Franken'],
			bayerisch: ['Bayern'],
			schwäbisch: ['Schwaben'],
			österreichisch: ['Österreich', 'Wiener'],
			italienisch: ['Italien'],
			französisch: ['Frankreich', 'Elsass', 'elsässisch'],
			mediterran: ['Mittelmeer', 'mediterane Küche'],
			griechisch: ['Griechenland'],
			spanisch: ['Spanien'],
			türkisch: ['Türkei'],
			orientalisch: ['arabisch', 'nahöstlich', 'levantinisch', 'marokkanisch'],
			indisch: ['Indien'],
			asiatisch: ['chinesisch', 'japanisch', 'thailändisch', 'vietnamesisch', 'koreanisch', 'Asien'],
			amerikanisch: ['USA', 'amerikanische Küche'],
			mexikanisch: ['Mexiko', 'Tex-Mex']
		}
	},
	{
		key: 'zutat',
		label: 'Hauptzutat',
		tags: {
			Rind: ['Rindfleisch', 'Beef'],
			Schwein: ['Schweinefleisch', 'Schweinebraten'],
			Hackfleisch: ['Hack', 'Gehacktes', 'Faschiertes'],
			Geflügel: ['Hähnchen', 'Hühnchen', 'Huhn', 'Pute', 'Truthahn', 'Ente', 'Gans', 'Chicken'],
			Lamm: ['Lammfleisch'],
			Wild: ['Reh', 'Hirsch', 'Wildschwein'],
			Fisch: ['Lachs', 'Forelle', 'Thunfisch', 'Kabeljau'],
			Meeresfrüchte: ['Garnelen', 'Shrimps', 'Muscheln'],
			Kartoffeln: ['Kartoffel', 'Erdäpfel'],
			Nudeln: ['Pasta', 'Spätzle'],
			Reis: ['Risotto'],
			Hülsenfrüchte: ['Linsen', 'Bohnen', 'Kichererbsen', 'Erbsen'],
			Kohl: ['Wirsing', 'Weißkohl', 'Rotkohl', 'Blaukraut', 'Sauerkraut', 'Grünkohl', 'Rosenkohl'],
			Kürbis: [],
			Pilze: ['Champignons', 'Pfifferlinge'],
			Gemüse: [],
			Käse: [],
			Quark: ['Topfen'],
			Obst: ['Äpfel', 'Apfel', 'Birnen', 'Birne', 'Beeren', 'Kirschen', 'Pflaumen', 'Zwetschgen', 'Rhabarber'],
			Schokolade: ['Kakao'],
			Nüsse: ['Mandeln', 'Haselnüsse', 'Walnüsse']
		}
	},
	{
		key: 'art',
		label: 'Art & Zubereitung',
		tags: {
			Auflauf: ['Überbacken', 'Gratin', 'Aufläufe'],
			Eintopf: ['Eintöpfe', 'Chili con Carne'],
			Braten: ['Schmorgericht', 'Schmoren', 'geschmort'],
			Pfannengericht: ['Pfanne', 'Wok'],
			Ofengericht: ['Blechgericht', 'Sheet Pan'],
			Grillen: ['BBQ', 'Grill', 'gegrillt', 'Barbecue'],
			Slowcooker: ['Slow Cooker', 'Schongarer', 'Crockpot'],
			Kuchen: ['Blechkuchen', 'Obstkuchen', 'Rührkuchen', 'Apfelkuchen', 'Käsekuchen', 'Gugelhupf'],
			Torte: ['Torten', 'Sahnetorte'],
			Plätzchen: ['Cookies', 'Kekse', 'Weihnachtsplätzchen', 'Lebkuchen', 'Spekulatius'],
			'Brot & Brötchen': ['Brot', 'Brötchen', 'Semmeln'],
			Hefeteig: ['Hefe'],
			Blätterteig: [],
			Mürbeteig: [],
			Sauerteig: ['Anstellgut'],
			'Soße & Dip': ['Soße', 'Sauce', 'Dip', 'Dressing', 'Marinade'],
			Eingemachtes: ['Einmachen', 'Einkochen', 'Marmelade', 'Konfitüre', 'Chutney', 'Vorrat'],
			Getränk: ['Getränke', 'Drink', 'Likör', 'Bowle', 'Punsch']
		}
	},
	{
		key: 'anlass',
		label: 'Anlass & Saison',
		tags: {
			Weihnachten: ['Advent', 'Weihnachtsbäckerei', 'Adventszeit'],
			Ostern: [],
			Silvester: [],
			Party: ['Partysuppe', 'Buffet', 'Fingerfood', 'Partyrezept'],
			Gäste: ['für Gäste', 'Besuch', 'festlich'],
			Kindergeburtstag: [],
			Frühling: ['Spargel', 'Bärlauch'],
			Sommer: [],
			Herbst: [],
			Winter: []
		}
	}
];

/** Wörter, die nur den Gang oder „schnell“ wiederholen – fliegen raus (eigenes Feld bzw. aus den Zeiten). */
const DROP = [
	'Hauptgericht',
	'Hauptgerichte',
	'Hauptspeise',
	'Hauptspeisen',
	'Hauptgang',
	'Mittagessen',
	'Abendessen',
	'Vorspeise',
	'Vorspeisen',
	'Suppe',
	'Suppen',
	'Salat',
	'Salate',
	'Beilage',
	'Beilagen',
	'Nachspeise',
	'Nachspeisen',
	'Nachtisch',
	'Dessert',
	'Desserts',
	'Gebäck',
	'Backen',
	'Kuchen & Gebäck',
	'Snack',
	'Snacks',
	'Schnell',
	'Schnelle Küche',
	'schnelle Gerichte',
	'Quick',
	'einfach'
];

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

const CANONICAL = new Map<string, { tag: string; group: string }>();
for (const g of TAG_GROUPS) {
	for (const [tag, syns] of Object.entries(g.tags)) {
		for (const s of [tag, ...syns]) CANONICAL.set(norm(s), { tag, group: g.key });
	}
}
const DROPPED = new Set(DROP.map(norm));

/** Alle festen Kategorien (für die KI und Vorschläge beim Bearbeiten). */
export const VOCAB_TAGS = TAG_GROUPS.flatMap((g) => Object.keys(g.tags)) as [string, ...string[]];

/** Gruppe einer gespeicherten Kategorie; null = freies Schlagwort. */
export function tagGroup(tag: string): string | null {
	return CANONICAL.get(norm(tag))?.group ?? null;
}

/**
 * Kategorien vereinheitlichen: Synonyme auf das feste Wort, Gang-/„schnell“-Wörter weg, doppelte weg.
 * Freie Schlagwörter bleiben, wie sie sind.
 */
export function canonicalTags(tags: string[]): string[] {
	const out: string[] = [];
	const seen = new Set<string>();
	for (const raw of tags) {
		const t = raw.trim().replace(/\s+/g, ' ');
		if (!t || DROPPED.has(norm(t))) continue;
		const key = CANONICAL.get(norm(t))?.tag ?? t;
		if (seen.has(norm(key))) continue;
		seen.add(norm(key));
		out.push(key);
	}
	return out;
}

/** Für die KI: die Gruppen als kompakte Liste. */
export function vocabularyPrompt() {
	return TAG_GROUPS.map((g) => `- ${g.label}: ${Object.keys(g.tags).join(', ')}`).join('\n');
}

export const TAG_RULE = `Kategorien ("tags") NUR aus dieser festen Liste wählen, keine eigenen Wörter:
${vocabularyPrompt()}
Regeln: "vegetarisch" nur ohne Fleisch und Fisch, "vegan" zusätzlich ohne Ei, Milch, Honig.
Höchstens eine Küche, nur wenn eindeutig. Hauptzutat: 1-2 prägende Zutaten (nicht Salz, Mehl, Butter …).
Art: wie das Gericht gemacht wird bzw. was es ist. Anlass/Saison nur, wenn klar erkennbar.
Den Gang (Hauptgericht, Suppe …) und "schnell" NICHT als Kategorie – dafür gibt es eigene Felder.
Insgesamt meist 2-5 Kategorien.`;

/** Wird erhöht, wenn sich die Liste wesentlich ändert – dann bietet die Verwaltung die Neu-Einordnung an. */
export const TAG_VERSION = 1;
