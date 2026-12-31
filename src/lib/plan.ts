/**
 * Wochenplan: Tage rechnen und die Zutaten eines Tages zusammenfassen.
 * Tage sind Texte 'YYYY-MM-DD' ohne Uhrzeit; gerechnet wird in UTC, damit die Zeitzone nichts verschiebt.
 */
import type { Ingredient } from './recipe.ts';
import { isPantry, stem } from './leftovers.ts';
import { formatQty, toMetric, unitLabel, UNITS, type UnitCode } from './units.ts';

export const MAX_PER_DAY = 6;

export const isDay = (s: unknown): s is string =>
	typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toDay(parseDay(s)) === s;

const parseDay = (s: string) => {
	const [y, m, d] = s.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d));
};
const toDay = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(day: string, n: number): string {
	const d = parseDay(day);
	d.setUTCDate(d.getUTCDate() + n);
	return toDay(d);
}

/** Montag der Woche, in der day liegt. */
export function mondayOf(day: string): string {
	const wd = (parseDay(day).getUTCDay() + 6) % 7; // Mo = 0 … So = 6
	return addDays(day, -wd);
}

/** Heute als 'YYYY-MM-DD' in der Ortszeit des Aufrufers (Browser bzw. Server). */
export function today(now = new Date()): string {
	return toDay(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}

export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

/** Für die Anzeige: Date-Objekt mittags UTC, damit toLocaleDateString mit timeZone 'UTC' den richtigen Tag zeigt. */
export const dayDate = (day: string) => parseDay(day);

export interface PlannedRecipe {
	title: string;
	ingredients: Ingredient[];
	/** Faktor für die Mengen (geplante / im Rezept angegebene Portionen) */
	factor: number;
}

export interface ShoppingItem {
	item: string;
	qty: number | null;
	qty_max: number | null;
	unit: UnitCode | null;
	/** mindestens eine Zeile ohne Mengenangabe („Salz nach Geschmack“) */
	unquantified: boolean;
	/** Grundzutat (Salz, Öl, Mehl …), meist im Haus */
	pantry: boolean;
	/** in welchen Rezepten */
	recipes: string[];
}

/** Masse und Volumen zum Zusammenzählen in g bzw. ml; Löffel bleiben Löffel (wie toMetric). */
function base(qty: number, unit: UnitCode | null): { qty: number; unit: UnitCode | null } {
	const m = toMetric(qty, unit);
	if (m.unit === 'kg') return { qty: (m.qty ?? 0) * 1000, unit: 'g' };
	if (m.unit === 'l') return { qty: (m.qty ?? 0) * 1000, unit: 'ml' };
	return { qty: m.qty ?? qty, unit: m.unit };
}

/**
 * Zutaten mehrerer Rezepte zu einer Einkaufsliste zusammenfassen: gleiche Zutat (grob nach Wortstamm)
 * mit gleicher bzw. umrechenbarer Einheit wird addiert, Spannen „2–3“ bleiben Spannen.
 */
export function combineIngredients(recipes: PlannedRecipe[]): ShoppingItem[] {
	const byKey = new Map<string, ShoppingItem>();
	for (const r of recipes) {
		for (const ing of r.ingredients) {
			const name = ing.item.trim();
			const key0 = stem(name) || name.toLowerCase();
			if (!key0) continue;
			const lo = ing.qty === null ? null : base(ing.qty * r.factor, ing.unit);
			const hi = ing.qty === null ? null : base((ing.qty_max ?? ing.qty) * r.factor, ing.unit);
			const unit = lo ? lo.unit : ing.unit;
			const key = `${key0}|${unit ?? ''}`;
			let s = byKey.get(key);
			if (!s) {
				s = { item: name, qty: null, qty_max: null, unit, unquantified: false, pantry: isPantry(name), recipes: [] };
				byKey.set(key, s);
			}
			if (lo && hi) {
				const hadRange = s.qty_max !== null;
				const prevQty = s.qty ?? 0;
				s.qty = prevQty + lo.qty;
				const isRange = hadRange || ing.qty_max !== null;
				s.qty_max = isRange ? (hadRange ? s.qty_max! : prevQty) + hi.qty : null;
			} else {
				s.unquantified = true;
			}
			if (!s.recipes.includes(r.title)) s.recipes.push(r.title);
		}
	}
	// Zeilen ganz ohne Menge („Salz“) in eine Zeile derselben Zutat mit Menge („1 Prise Salz“) übernehmen
	for (const [key, s] of byKey) {
		if (s.qty !== null || s.unit !== null) continue;
		const stemKey = key.slice(0, key.lastIndexOf('|'));
		const other = [...byKey].find(([k, o]) => k !== key && k.startsWith(stemKey + '|') && o.qty !== null);
		if (!other) continue;
		other[1].unquantified = true;
		for (const t of s.recipes) if (!other[1].recipes.includes(t)) other[1].recipes.push(t);
		byKey.delete(key);
	}
	// Zum Anzeigen wieder in handliche Einheiten (1500 g → 1,5 kg)
	return [...byKey.values()]
		.map((s) => {
			if (s.qty === null || !s.unit || !('base' in UNITS[s.unit])) return s;
			const m = toMetric(s.qty, s.unit);
			const f = m.qty !== null && s.qty ? m.qty / s.qty : 1;
			return { ...s, qty: m.qty, qty_max: s.qty_max === null ? null : s.qty_max * f, unit: m.unit };
		})
		.sort((a, b) => Number(a.pantry) - Number(b.pantry) || a.item.localeCompare(b.item, 'de'));
}

/** Menge einer Einkaufszeile, z. B. „2–3 Zehen“ (lang: Sprache der Einheiten). */
export function shoppingAmount(s: ShoppingItem, lang: 'de' | 'en'): string {
	if (s.qty === null) return '';
	const max = s.qty_max !== null && Math.abs(s.qty_max - s.qty) > 1e-9 ? s.qty_max : null;
	return `${formatQty(s.qty, lang)}${max !== null ? `–${formatQty(max, lang)}` : ''} ${unitLabel(s.unit, max ?? s.qty, lang)}`.trim();
}

/** Ganze Zeile, z. B. „1 Prise Salz + nach Bedarf“; asNeeded ist der übersetzte Text für „nach Bedarf“. */
export function shoppingLine(s: ShoppingItem, lang: 'de' | 'en', asNeeded: string): string {
	const a = shoppingAmount(s, lang);
	const extra = s.unquantified ? (a ? ` + ${asNeeded}` : ` (${asNeeded})`) : '';
	return `${a ? a + ' ' : ''}${s.item}${extra}`;
}

/**
 * Faktor für die Mengen eines Plan-Eintrags. Hat das Rezept keine Portionsangabe, zählt die
 * geplante Zahl als Vielfaches des Rezepts (2 = doppelte Menge).
 */
export const planFactor = (servings: number | null, recipeServings: number | null) =>
	servings ? servings / (recipeServings || 1) : 1;

/** Kleinste Menge, die der Knopf − erreicht */
export const MIN_SERVINGS = 1 / 8;
/** Eine Stufe weniger: 3 → 2 → 1 → ½ → ¼ → ⅛ */
export const fewer = (n: number) => (n > 1 ? Math.ceil(n) - 1 : ([1 / 2, 1 / 4].find((x) => x < n) ?? MIN_SERVINGS));
/** Eine Stufe mehr: ⅛ → ¼ → ½ → 1 → 2 → 3 */
export const more = (n: number) => (n >= 1 ? Math.floor(n) + 1 : ([1 / 4, 1 / 2].find((x) => x > n) ?? 1));
