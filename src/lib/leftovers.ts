/**
 * Restekiste: Welche Rezepte passen zu dem, was noch da ist?
 * Reiner Textvergleich der Zutaten, ohne KI. Bewusst einfach gehalten, damit nachvollziehbar bleibt,
 * warum ein Rezept vorgeschlagen wird.
 */

/** Grundzutaten, die man meist im Haus hat. */
export const STAPLES = ['Salz', 'Pfeffer', 'Öl', 'Wasser', 'Zucker', 'Mehl', 'Essig', 'Backpulver', 'Natron', 'Muskat'];

/** Eingabe wie „Eier, 2 Zucchini und Reis“ in einzelne Zutaten zerlegen. */
export function parseHave(text: string): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of text.split(/[,;\n]|\s+und\s+|\s+&\s+/i)) {
		const item = raw
			.replace(/^[\s\d.,½¼¾/-]+(g|kg|ml|l|stk\.?|stück)?\s+/i, '') // Mengen davor ignorieren
			.trim();
		const key = stem(item);
		if (key && !seen.has(key)) {
			seen.add(key);
			out.push(item);
		}
	}
	return out;
}

/** Kleinbuchstaben, Umlaute auflösen (Apfel/Äpfel), nur Buchstaben. */
function normalize(s: string) {
	return s
		.toLowerCase()
		.replace(/ß/g, 'ss')
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^a-z]+/g, ' ')
		.trim();
}

/** Grober deutscher Wortstamm: übliche Plural-/Beugungsendungen abschneiden (Tomaten → tomat, Eier → ei). */
function stemWord(w: string) {
	for (const end of ['en', 'er', 'n', 'e', 's']) {
		if (w.length - end.length >= 2 && w.endsWith(end)) return w.slice(0, -end.length);
	}
	return w;
}

function stem(s: string) {
	return normalize(s).split(' ').filter(Boolean).map(stemWord).join(' ');
}

/** Wörter einer Zutat, unverändert und als Stamm. */
function words(s: string) {
	return normalize(s)
		.split(' ')
		.filter(Boolean)
		.map((w) => ({ raw: w, stem: stemWord(w) }));
}

/**
 * Passt das Vorhandene `have` zur Zutat?
 * - als ganzes Wort, am Wortanfang (Ei → Eigelb) oder Wortende (Sahne → Schlagsahne, Tomaten → Kirschtomaten)
 * - lange Wörter auch mitten in Zusammensetzungen
 */
export function matches(have: string, ingredient: string) {
	// mehrere Wörter („rote Linsen“, „Reste Sahne“): das Hauptwort steht am Ende
	const last = normalize(have).split(' ').at(-1);
	if (!last) return false;
	const h = { raw: last, stem: stemWord(last) };
	return words(ingredient).some((w) => wordMatch(h, w));
}

function wordMatch(h: { raw: string; stem: string }, w: { raw: string; stem: string }) {
	if (w.stem === h.stem || w.raw === h.raw) return true;
	if (w.raw.startsWith(h.stem) || w.raw.endsWith(h.raw)) return true;
	if (h.stem.length < 4) return false; // „Ei“ nicht in „Reis“
	// Zusammensetzungen: Schlagsahne, Kirschtomaten; mittendrin erst ab 6 Buchstaben (nicht „Reis“ in „Preiselbeeren“)
	return w.stem.endsWith(h.stem) || (h.stem.length >= 6 && w.raw.includes(h.stem));
}

export interface LeftoverRecipe {
	id: number;
	title: string;
	ingredients: { item: string }[];
}

export interface LeftoverMatch {
	id: number;
	title: string;
	/** welche der eigenen Zutaten verwendet werden */
	used: string[];
	/** Zutaten des Rezepts, die man aus dem Vorrat hat */
	have: string[];
	/** Grundzutaten, die als vorhanden angenommen wurden */
	staples: string[];
	/** was noch fehlt */
	missing: string[];
}

/**
 * Rezepte nach Passung sortieren: zuerst die, die am meisten der eigenen Zutaten verbrauchen,
 * dann die, bei denen am wenigsten fehlt. Rezepte ohne Treffer fallen weg.
 */
export function rankByLeftovers(
	recipes: LeftoverRecipe[],
	haveList: string[],
	opts: { assumeStaples?: boolean } = {}
): LeftoverMatch[] {
	const assumeStaples = opts.assumeStaples ?? true;
	const out: LeftoverMatch[] = [];
	for (const r of recipes) {
		const used = new Set<string>();
		const have: string[] = [];
		const staples: string[] = [];
		const missing: string[] = [];
		const seen = new Set<string>();
		for (const ing of r.ingredients) {
			const name = ing.item.trim();
			const key = stem(name);
			if (!key || seen.has(key)) continue;
			seen.add(key);
			const hit = haveList.filter((h) => matches(h, name));
			if (hit.length) {
				hit.forEach((h) => used.add(h));
				have.push(name);
			} else if (assumeStaples && STAPLES.some((s) => isStaple(s, name))) {
				staples.push(name);
			} else {
				missing.push(name);
			}
		}
		if (used.size) out.push({ id: r.id, title: r.title, used: [...used], have, staples, missing });
	}
	return out.sort(
		(a, b) => b.used.length - a.used.length || a.missing.length - b.missing.length || a.title.localeCompare(b.title, 'de')
	);
}

/** Grundzutat erkannt, wenn ein Wort der Zutat darauf endet (Olivenöl, Puderzucker), nicht nur darin vorkommt. */
function isStaple(staple: string, ingredient: string) {
	const s = normalize(staple);
	return words(ingredient).some((w) => w.raw === s || w.stem === stemWord(s) || (w.raw.endsWith(s) && w.raw.length > s.length + 2));
}
