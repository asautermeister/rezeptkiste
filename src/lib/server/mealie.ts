import type { Course } from '#lib/course.ts';
import { webUrl, type Ingredient, type Step } from '#lib/recipe.ts';
import type { UnitCode } from '#lib/units.ts';
import { config } from './config.ts';
import { db } from './db.ts';
import { savePhoto } from './photos.ts';
import { createPendingRecipe, saveRecipe, setDishPhoto, type RecipeInput } from './recipes.ts';

/**
 * Rezepte aus einer Mealie-Instanz übernehmen (https://mealie.io, REST-API mit API-Token).
 * Die Felder werden direkt übertragen – ohne KI. Adresse und Token setzt der Admin
 * (MEALIE_URL, MEALIE_TOKEN), daher gilt hier die Sperrliste für interne Adressen nicht.
 */

// ---------------------------------------------------------------------------
// Mealie-Datenformat (nur die Felder, die wir brauchen; v1 und v2)

interface MealieNamed {
	name?: string | null;
	pluralName?: string | null;
	abbreviation?: string | null;
}

export interface MealieIngredient {
	quantity?: number | null;
	unit?: MealieNamed | null;
	food?: MealieNamed | null;
	note?: string | null;
	display?: string | null;
	/** Zwischenüberschrift, gilt ab dieser Zutat */
	title?: string | null;
	originalText?: string | null;
	disableAmount?: boolean;
}

export interface MealieRecipe {
	id: string;
	slug: string;
	name?: string | null;
	description?: string | null;
	image?: string | null;
	recipeYield?: string | null;
	recipeServings?: number | null;
	recipeYieldQuantity?: number | null;
	prepTime?: string | null;
	performTime?: string | null;
	cookTime?: string | null;
	totalTime?: string | null;
	/** ab Mealie 3: dieselben Zeiten in Sekunden */
	prepTimeSeconds?: number | null;
	performTimeSeconds?: number | null;
	totalTimeSeconds?: number | null;
	recipeCategory?: MealieNamed[] | null;
	tags?: MealieNamed[] | null;
	recipeIngredient?: MealieIngredient[] | null;
	recipeInstructions?: { title?: string | null; text?: string | null }[] | null;
	notes?: { title?: string | null; text?: string | null }[] | null;
	orgURL?: string | null;
	settings?: { disableAmount?: boolean } | null;
}

interface MealiePage {
	items: { id: string; slug: string }[];
	total?: number;
	total_pages?: number;
	totalPages?: number;
}

// ---------------------------------------------------------------------------
// Umwandlung

/** Einheitennamen (klein, ohne Punkt) → Code der Rezeptkiste */
const UNIT_WORDS: Record<string, UnitCode> = {};
const addUnit = (code: UnitCode, ...words: string[]) => words.forEach((w) => (UNIT_WORDS[w] = code));
addUnit('g', 'g', 'gr', 'gramm', 'gram', 'grams');
addUnit('kg', 'kg', 'kilo', 'kilogramm', 'kilogram', 'kilograms');
addUnit('mg', 'mg', 'milligramm', 'milligram');
addUnit('ml', 'ml', 'milliliter', 'millilitre', 'milliliters');
addUnit('cl', 'cl', 'zentiliter', 'centiliter');
addUnit('dl', 'dl', 'deziliter', 'deciliter');
addUnit('l', 'l', 'liter', 'litre', 'liters');
addUnit('tbsp', 'el', 'esslöffel', 'eßlöffel', 'tbsp', 'tablespoon', 'tablespoons', 'tbs');
addUnit('tsp', 'tl', 'teelöffel', 'tsp', 'teaspoon', 'teaspoons');
addUnit('pinch', 'prise', 'prisen', 'pinch', 'pinches');
addUnit('knife_tip', 'msp', 'messerspitze', 'messerspitzen');
addUnit('dash', 'schuss', 'dash', 'spritzer');
addUnit('drop', 'tropfen', 'drop', 'drops');
addUnit('bunch', 'bund', 'bunch', 'bunches');
addUnit('sprig', 'zweig', 'zweige', 'sprig', 'sprigs');
addUnit('slice', 'scheibe', 'scheiben', 'slice', 'slices');
addUnit('clove', 'zehe', 'zehen', 'clove', 'cloves');
addUnit('can', 'dose', 'dosen', 'can', 'cans');
addUnit('packet', 'päckchen', 'pck', 'pk', 'pkg', 'packung', 'packungen', 'packet', 'packets', 'package');
addUnit('cube', 'würfel', 'cube', 'cubes');
addUnit('handful', 'handvoll', 'handful', 'handfuls');
addUnit('head', 'kopf', 'köpfe', 'head', 'heads');
addUnit('stick', 'stange', 'stangen', 'stick', 'sticks');
addUnit('sheet', 'blatt', 'blätter', 'sheet', 'sheets');
addUnit('cup_de', 'tasse', 'tassen');
addUnit('cup', 'cup', 'cups');
addUnit('glass', 'glas', 'gläser', 'glass', 'glasses');
addUnit('piece', 'stück', 'stk', 'st', 'piece', 'pieces', 'pc', 'pcs');
addUnit('pound_de', 'pfund', 'pfd');
addUnit('lb', 'lb', 'lbs', 'pound', 'pounds');
addUnit('oz', 'oz', 'ounce', 'ounces', 'unze', 'unzen');
addUnit('fl_oz', 'fl oz', 'floz', 'fluid ounce', 'fluid ounces');

export function unitCode(word: string | null | undefined): UnitCode | null {
	if (!word) return null;
	const key = word.trim().toLowerCase().replace(/\.$/, '');
	return Object.hasOwn(UNIT_WORDS, key) ? UNIT_WORDS[key] : null;
}

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };

function parseNumber(s: string): number | null {
	s = s.trim();
	if (FRACTIONS[s] !== undefined) return FRACTIONS[s];
	const mixed = /^(\d+)\s*([½¼¾⅓⅔⅛])$/.exec(s);
	if (mixed) return Number(mixed[1]) + FRACTIONS[mixed[2]];
	const frac = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(s); // „1/2“ und „1 1/2“
	if (frac) return Number(frac[3]) ? Number(frac[1] ?? 0) + Number(frac[2]) / Number(frac[3]) : null;
	const n = Number(s.replace(',', '.'));
	return Number.isFinite(n) ? n : null;
}

const NUM = String.raw`(?:\d+\s*[½¼¾⅓⅔⅛]|(?:\d+\s+)?\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?|[½¼¾⅓⅔⅛])`;
const LINE = new RegExp(String.raw`^(${NUM})(?:\s*[-–]\s*(${NUM}))?\s*(.*)$`);

/**
 * Zutatenzeile ohne Struktur („2–3 EL Zucker, fein“) zerlegen – für Mealie-Rezepte, bei denen
 * die Mengen nicht erfasst wurden (alles steht in der Notiz).
 */
export function parseIngredientLine(line: string, group: string | null): Ingredient {
	const text = line.trim().replace(/\s+/g, ' ');
	const m = LINE.exec(text);
	if (!m) return { group, qty: null, qty_max: null, unit: null, item: text, note: null, original: text };
	let rest = m[3];
	let unit: UnitCode | null = null;
	const word = /^([^\s,]+)\s+(.*)$/.exec(rest);
	if (word && unitCode(word[1])) {
		unit = unitCode(word[1]);
		rest = word[2];
	}
	const [item, ...noteParts] = rest.split(',');
	const note = noteParts.join(',').trim() || null;
	return {
		group,
		qty: parseNumber(m[1]),
		qty_max: m[2] ? parseNumber(m[2]) : null,
		// Stückzahl ohne Einheit („3 Eier“) wie bei der Erkennung als „piece“
		unit: unit ?? 'piece',
		item: item.trim() || rest.trim() || text,
		note,
		original: text
	};
}

function ingredients(r: MealieRecipe): Ingredient[] {
	const unstructured = !!r.settings?.disableAmount;
	const out: Ingredient[] = [];
	let group: string | null = null;
	for (const ing of r.recipeIngredient ?? []) {
		if (ing.title?.trim()) group = ing.title.trim();
		const note = ing.note?.trim() || null;
		const food = ing.food?.name?.trim() || null;
		const original = (ing.originalText || ing.display || '').trim();
		// Ohne erfasste Menge/Zutat steht alles im Text – den zerlegen wir selbst
		// (Ungeparste Zeilen haben je nach Version Menge 0 oder 1 – ohne Einheit und Zutat zählt nur der Text.)
		if (unstructured || ing.disableAmount || (!food && !ing.unit)) {
			const line = note || original;
			if (!line) continue;
			out.push({ ...parseIngredientLine(line, group), original: original || line });
			continue;
		}
		const unitName = ing.unit?.name?.trim() || null;
		const unit = unitCode(unitName) ?? unitCode(ing.unit?.abbreviation);
		// Einheit, die wir nicht kennen: als Notiz behalten
		const extra = unitName && !unit ? unitName : null;
		const item = food ?? note ?? original;
		const itemNote = [extra, food ? note : null].filter(Boolean).join(', ') || null;
		const qty = ing.quantity && ing.quantity > 0 ? ing.quantity : null;
		const composed = [qty, unitName, item, itemNote && food ? `(${note})` : null].filter(Boolean).join(' ');
		out.push({ group, qty, qty_max: null, unit: unit ?? (qty && !extra ? 'piece' : null), item, note: itemNote, original: original || composed });
	}
	return out;
}

function seconds(v: number | null | undefined): number | null {
	return v && v > 0 ? Math.round(v / 60) : null;
}

/** „1 hour 30 minutes“, „1 Std. 30 Min.“, „45 min“, „PT1H30M“, „90“ → Minuten */
export function parseDuration(v: string | null | undefined): number | null {
	if (!v) return null;
	const s = v.trim().toLowerCase();
	const iso = /^p(?:(\d+)d)?(?:t(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m)?(?:\d+(?:\.\d+)?s)?)?$/.exec(s);
	if (iso) {
		const min = Number(iso[1] ?? 0) * 1440 + Number(iso[2] ?? 0) * 60 + Number(iso[3] ?? 0);
		return min > 0 ? Math.round(min) : null;
	}
	if (/^\d+$/.test(s)) return Number(s) || null;
	let min = 0;
	for (const m of s.matchAll(/(\d+(?:[.,]\d+)?)\s*(tag|tage|day|days|d\b|stunden|stunde|std|hours|hour|hrs|hr|h\b|minuten|minute|mins|min|m\b)/g)) {
		const n = Number(m[1].replace(',', '.'));
		const u = m[2];
		min += /^(tag|tage|day|days|d)$/.test(u) ? n * 1440 : /^(stunden|stunde|std|hours|hour|hrs|hr|h)$/.test(u) ? n * 60 : n;
	}
	return min > 0 ? Math.round(min) : null;
}

function servings(r: MealieRecipe): { qty: number | null; unit: string | null } {
	const y = r.recipeYield?.trim() || '';
	const m = /^(\d+(?:[.,]\d+)?)\s*(.*)$/.exec(y);
	if (r.recipeServings && r.recipeServings > 0) {
		return { qty: r.recipeServings, unit: m && Number(m[1].replace(',', '.')) === r.recipeServings ? m[2] || 'Portionen' : 'Portionen' };
	}
	if (m) return { qty: Number(m[1].replace(',', '.')), unit: m[2] || null };
	if (r.recipeYieldQuantity && r.recipeYieldQuantity > 0) return { qty: r.recipeYieldQuantity, unit: y || null };
	return { qty: null, unit: y || null };
}

const COURSE_WORDS: [RegExp, Course][] = [
	[/hauptgericht|hauptspeise|hauptgang|main|dinner|abendessen|mittagessen/, 'hauptgericht'],
	[/vorspeise|starter|appetizer|antipast/, 'vorspeise'],
	[/suppe|soup/, 'suppe'],
	[/salat|salad/, 'salat'],
	[/beilage|side/, 'beilage'],
	[/nachspeise|nachtisch|dessert/, 'nachspeise'],
	[/kuchen|gebäck|backen|torte|kekse|plätzchen|cookies|cake|baking|brot|bread/, 'gebaeck']
];

/** Gang aus Mealie-Kategorien erraten; null = später über „neu einordnen“ */
function guessCourse(names: string[]): Course | null {
	for (const n of names.map((x) => x.toLowerCase())) {
		for (const [re, c] of COURSE_WORDS) if (re.test(n)) return c;
	}
	return null;
}

/** Mealie-Rezept → Rezeptkiste */
export function mealieToInput(r: MealieRecipe): RecipeInput {
	const categories = (r.recipeCategory ?? []).map((c) => c.name?.trim()).filter((x): x is string => !!x);
	const tags = (r.tags ?? []).map((t) => t.name?.trim()).filter((x): x is string => !!x);
	const steps: Step[] = (r.recipeInstructions ?? [])
		.map((s) => {
			const text = s.text?.trim() || '';
			const title = s.title?.trim();
			return { text: title ? `${title}: ${text}` : text };
		})
		.filter((s) => s.text);
	const notes = (r.notes ?? [])
		.map((n) => [n.title?.trim(), n.text?.trim()].filter(Boolean).join('\n'))
		.filter(Boolean)
		.join('\n\n');
	const prep = seconds(r.prepTimeSeconds) ?? parseDuration(r.prepTime);
	const cook = seconds(r.performTimeSeconds) ?? parseDuration(r.performTime) ?? parseDuration(r.cookTime);
	const total = seconds(r.totalTimeSeconds) ?? parseDuration(r.totalTime);
	const { qty, unit } = servings(r);
	return {
		title: r.name?.trim() || r.slug,
		description: r.description?.trim() || null,
		servings_qty: qty,
		servings_unit: unit,
		prep_min: prep ?? (!cook && total ? total : null),
		cook_min: cook,
		rest_min: null,
		source_text: 'Mealie',
		source_url: webUrl(r.orgURL),
		origin: null,
		course: guessCourse([...categories, ...tags]),
		ingredients: ingredients(r),
		steps,
		notes: notes || null,
		tags: [...categories, ...tags]
	};
}

// ---------------------------------------------------------------------------
// Abruf

export class MealieError extends Error {}

async function get(path: string, accept = 'application/json'): Promise<Response> {
	const m = config.mealie;
	if (!m) throw new MealieError('Mealie ist nicht eingerichtet (MEALIE_URL, MEALIE_TOKEN).');
	let res: Response;
	try {
		res = await fetch(`${m.url}${path}`, {
			headers: { Authorization: `Bearer ${m.token}`, Accept: accept },
			signal: AbortSignal.timeout(30_000)
		});
	} catch (err) {
		throw new MealieError(`Mealie ist nicht erreichbar (${err instanceof Error ? err.message : err}).`);
	}
	if (res.status === 401 || res.status === 403) throw new MealieError('Mealie lehnt das Token ab (MEALIE_TOKEN prüfen).');
	if (!res.ok) throw new MealieError(`Mealie antwortet mit Fehler ${res.status} (${path}).`);
	return res;
}

async function getJson<T>(path: string): Promise<T> {
	const res = await get(path);
	try {
		return (await res.json()) as T;
	} catch {
		throw new MealieError(`Mealie liefert kein JSON (${path}) – stimmt MEALIE_URL?`);
	}
}

/** Alle Rezepte (nur id/slug) */
export async function listMealieRecipes(): Promise<{ id: string; slug: string }[]> {
	const out: { id: string; slug: string }[] = [];
	for (let page = 1; page < 1000; page++) {
		const p = await getJson<MealiePage>(`/api/recipes?page=${page}&perPage=100`);
		if (!Array.isArray(p.items)) throw new MealieError('Unerwartete Antwort von Mealie (/api/recipes).');
		out.push(...p.items.map((i) => ({ id: i.id, slug: i.slug })));
		const pages = p.total_pages ?? p.totalPages ?? 1;
		if (page >= pages || p.items.length === 0) break;
	}
	return out;
}

// ---------------------------------------------------------------------------
// Übernahme

export function isImported(mealieId: string) {
	return !!db().prepare('SELECT 1 FROM mealie_imports WHERE mealie_id = ?').get(mealieId);
}

export function importedCount() {
	return (db().prepare('SELECT COUNT(*) AS n FROM mealie_imports').get() as { n: number }).n;
}

/** Ein Mealie-Rezept als neues Rezept (Status „zu prüfen“) anlegen, mit Bild. */
export async function importMealieRecipe(slug: string, by: string): Promise<number> {
	const r = await getJson<MealieRecipe>(`/api/recipes/${encodeURIComponent(slug)}`);
	const input = mealieToInput(r);
	const id = createPendingRecipe([], by);
	saveRecipe(id, input, { status: 'review', by, lang: 'de', imported: { text: null } });
	db().prepare('INSERT OR IGNORE INTO mealie_imports (mealie_id, recipe_id) VALUES (?, ?)').run(r.id, id);
	if (r.image) {
		try {
			const res = await get(`/api/media/recipes/${encodeURIComponent(r.id)}/images/original.webp`, 'image/*');
			const type = res.headers.get('content-type')?.split(';')[0] || 'image/webp';
			const file = new File([new Uint8Array(await res.arrayBuffer())], `${r.slug}.webp`, { type });
			const photo = await savePhoto(file, { kind: 'dish', uploadedBy: by });
			setDishPhoto(id, photo.id, by);
		} catch (err) {
			console.warn(`Mealie ${r.slug}: Bild nicht übernommen:`, err instanceof Error ? err.message : err);
		}
	}
	return id;
}
