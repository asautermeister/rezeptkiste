import crypto from 'node:crypto';
import type { UiLang } from '#lib/i18n/index.ts';
import { sourceLang } from '#lib/languages.ts';
import { USABLE } from '#lib/status.ts';
import type { Ingredient } from '#lib/recipe.ts';
import { FILE_LANG, fileProblems, MAX_FILE_BYTES, recipeFile, RecipeFileSchema, type FileProblem, type FileRecipe } from '#lib/recipe-file.ts';
import { TAG_VERSION } from '#lib/tags.ts';
import { UNITS, type UnitCode } from '#lib/units.ts';
import { config } from './config.ts';
import { db } from './db.ts';
import { EXAMPLE_RECIPES } from './example-recipes.ts';
import { unitCode } from './mealie.ts';
import { createPendingRecipe, getRecipe, saveRecipe } from './recipes.ts';

const SHOWN = 20;
const KEEP_MS = 15 * 60_000;

/** Geprüfte Dateien warten hier auf „Übernehmen“ – je Person höchstens eine, nur im Speicher. */
const pending = new Map<number, { token: string; recipes: FileRecipe[]; at: number }>();

const titleKey = (t: string) => t.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de');

/** Nach Titel trennen: neu oder schon da (in der Kiste, auch als Übersetzung, oder weiter oben in der Datei) */
function split(recipes: FileRecipe[]) {
	const seen = new Set((db().prepare('SELECT title FROM recipe_content').all() as { title: string }[]).map((r) => titleKey(r.title)));
	const fresh: FileRecipe[] = [];
	const known: string[] = [];
	for (const r of recipes) {
		const key = titleKey(r.title);
		if (seen.has(key)) known.push(r.title);
		else fresh.push(r);
		seen.add(key);
	}
	return { fresh, known };
}

export type FileCheck =
	| { ok: false; error: 'none' | 'tooBig' | 'noJson' }
	| { ok: false; error: 'problems'; problems: FileProblem[]; more: number }
	| { ok: true; token: string; fresh: string[]; freshCount: number; known: string[]; knownCount: number };

/** Datei vollständig prüfen, ohne etwas zu speichern */
export async function checkRecipeFile(file: unknown, personId: number): Promise<FileCheck> {
	pending.delete(personId);
	if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'none' };
	if (file.size > MAX_FILE_BYTES) return { ok: false, error: 'tooBig' };
	let raw: unknown;
	try {
		raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
	} catch {
		return { ok: false, error: 'noJson' };
	}
	const parsed = RecipeFileSchema.safeParse(raw);
	if (!parsed.success) {
		const all = fileProblems(parsed.error, raw);
		return { ok: false, error: 'problems', problems: all.slice(0, SHOWN), more: Math.max(0, all.length - SHOWN) };
	}
	const { fresh, known } = split(parsed.data.recipes);
	const token = crypto.randomUUID();
	if (fresh.length) {
		const at = Date.now();
		pending.set(personId, { token, recipes: parsed.data.recipes, at });
		setTimeout(() => pending.get(personId)?.at === at && pending.delete(personId), KEEP_MS).unref();
	}
	return {
		ok: true,
		token,
		fresh: fresh.slice(0, SHOWN).map((r) => r.title),
		freshCount: fresh.length,
		known: known.slice(0, SHOWN),
		knownCount: known.length
	};
}

function toIngredient(i: FileRecipe['ingredients'][number]): Ingredient {
	const unit = i.unit ? (Object.hasOwn(UNITS, i.unit) ? (i.unit as UnitCode) : unitCode(i.unit)) : null;
	// Einheit, die wir nicht kennen: als Notiz behalten (wie beim Mealie-Import)
	const note = [i.unit && !unit ? i.unit : null, i.note].filter(Boolean).join(', ') || null;
	return { group: i.group, qty: i.quantity, qty_max: i.quantity_max, unit, item: i.name, note, original: i.original ?? '' };
}

/** Die geprüfte Datei übernehmen: alle neuen Rezepte oder keins. null = Prüfung abgelaufen */
export function importCheckedFile(token: string, person: { id: number; name: string }): { added: number; skipped: number } | null {
	const p = pending.get(person.id);
	if (!p || p.token !== token || Date.now() - p.at > KEEP_MS) return null;
	pending.delete(person.id);
	return db().transaction(() => {
		// noch einmal vergleichen: Seit der Prüfung kann jemand ein Rezept angelegt haben
		const { fresh, known } = split(p.recipes);
		for (const r of fresh) {
			const id = createPendingRecipe([], person.name);
			saveRecipe(
				id,
				{
					title: r.title,
					description: r.description,
					servings_qty: r.servings.quantity,
					servings_unit: r.servings.unit,
					prep_min: r.prep_min,
					cook_min: r.cook_min,
					rest_min: r.rest_min,
					source_text: r.source,
					source_url: r.source_url,
					origin: r.origin,
					course: r.course,
					ingredients: r.ingredients.map(toIngredient),
					steps: r.steps.map((text) => ({ text })),
					notes: r.notes,
					tags: r.tags
				},
				// Mit Gang und Kategorien gilt ein Rezept als eingeordnet, sonst bietet die Verwaltung es an
				{
					status: 'ready',
					by: person.name,
					lang: r.lang ? sourceLang(r.lang) : config.recipeLanguages[0],
					imported: { text: null },
					tagsVersion: r.course && r.tags.length ? TAG_VERSION : undefined
				}
			);
		}
		return { added: fresh.length, skipped: known.length };
	})();
}

/** Alle erkannten und fertigen Rezepte im Original, ohne Fotos und Übersetzungen */
export function exportRecipes() {
	const ids = db().prepare(`SELECT id FROM recipes WHERE status ${USABLE} ORDER BY id`).all() as { id: number }[];
	return recipeFile(
		ids.flatMap(({ id }) => {
			const r = getRecipe(id);
			if (!r) return [];
			return {
				title: r.title,
				lang: FILE_LANG.test(r.lang) ? r.lang : null,
				description: r.description,
				servings: { quantity: r.servings_qty, unit: r.servings_unit },
				prep_min: r.prep_min,
				cook_min: r.cook_min,
				rest_min: r.rest_min,
				origin: r.origin,
				source: r.source_text,
				source_url: r.source_url,
				course: r.course,
				tags: r.tags,
				ingredients: r.ingredients.map((i) => ({ group: i.group, quantity: i.qty, quantity_max: i.qty_max, unit: i.unit, name: i.item, note: i.note, original: i.original || null })),
				steps: r.steps.map((s) => s.text),
				notes: r.notes
			};
		})
	);
}

/** Vorlage: zwei Beispielrezepte in der Sprache der Oberfläche – eins davon mit Zwischenüberschriften */
export function templateFile(lang: UiLang) {
	const n = lang === 'en' ? 1 : 0;
	return recipeFile(
		EXAMPLE_RECIPES.slice(0, 2).map((x) => ({
			title: x.title[n],
			lang,
			description: x.description[n],
			servings: { quantity: x.servings_qty, unit: x.servings_unit[n] },
			prep_min: x.prep_min,
			cook_min: x.cook_min,
			rest_min: x.rest_min,
			origin: x.origin,
			source: null,
			source_url: null,
			course: x.course,
			tags: x.tags,
			ingredients: x.ingredients.map(([quantity, unit, name, note, group]) => ({
				group: group?.[n] ?? null,
				quantity,
				quantity_max: null,
				unit,
				name: name[n],
				note: note?.[n] ?? null,
				original: null
			})),
			steps: x.steps.map((s) => s[n]),
			notes: null
		}))
	);
}

export const jsonDownload = (data: unknown, name: string) =>
	new Response(JSON.stringify(data, null, 2) + '\n', {
		headers: {
			'Content-Type': 'application/json; charset=utf-8',
			'Content-Disposition': `attachment; filename="${name}"`,
			'Cache-Control': 'no-store'
		}
	});
