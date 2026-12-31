import type { Ingredient } from '#lib/recipe.ts';
import type { Course } from '#lib/course.ts';
import { isDay, MAX_PER_DAY } from '#lib/plan.ts';
import { USABLE } from '#lib/status.ts';
import { db } from './db.ts';
import { contentOn } from './recipes.ts';

/** Ein Rezept im Wochenplan, mit Zutaten in der Sprache der Person (Original, wenn keine aktuelle Übersetzung da ist). */
export interface PlanEntry {
	id: number;
	day: string;
	recipe_id: number;
	title: string;
	course: Course | null;
	thumb_photo_id: number | null;
	/** geplante Portionen; null = wie im Rezept */
	servings: number | null;
	recipe_servings: number | null;
	servings_unit: string | null;
	lang: string;
	ingredients: Ingredient[];
}

/** Fehler mit Text-Schlüssel, damit die Meldung in der Sprache der Oberfläche erscheint. */
export class PlanError extends Error {
	constructor(public key: 'plan.errDay' | 'plan.errRecipe' | 'plan.errFull' | 'plan.errServings') {
		super(key);
	}
}

/** Alle Einträge von from bis to (jeweils 'YYYY-MM-DD', einschließlich), nach Tag und Reihenfolge. */
export function planEntries(from: string, to: string, lang: string): PlanEntry[] {
	const rows = db()
		.prepare(
			`SELECT p.id, p.day, p.recipe_id, p.servings, c.title, c.ingredients, c.lang, r.course,
				r.servings_qty AS recipe_servings, r.servings_unit,
				COALESCE(r.dish_photo_id,
					(SELECT rp.photo_id FROM recipe_photos rp JOIN photos ph ON ph.id = rp.photo_id
					 WHERE rp.recipe_id = r.id AND ph.mime <> 'application/pdf' ORDER BY rp.position LIMIT 1)) AS thumb_photo_id
			 FROM plan_entries p
			 JOIN recipes r ON r.id = p.recipe_id
			 LEFT JOIN recipe_content c ON ${contentOn(lang)}
			 WHERE p.day BETWEEN ? AND ?
			 ORDER BY p.day, p.position, p.id`
		)
		.all(from, to) as (Omit<PlanEntry, 'ingredients' | 'title'> & { title: string | null; ingredients: string | null })[];
	return rows.map((r) => ({
		...r,
		title: r.title ?? '',
		ingredients: r.ingredients ? (JSON.parse(r.ingredients) as Ingredient[]) : []
	}));
}

const checkServings = (n: number | null) => {
	if (n !== null && !(n > 0 && n <= 1000)) throw new PlanError('plan.errServings');
};

/** Rezept an einem Tag einplanen – höchstens MAX_PER_DAY pro Tag. servings null = wie im Rezept. */
export function addPlanEntry(day: string, recipeId: number, personId: number | null, servings: number | null = null): number {
	if (!isDay(day)) throw new PlanError('plan.errDay');
	checkServings(servings);
	const d = db();
	return d.transaction(() => {
		const exists = d.prepare(`SELECT 1 FROM recipes WHERE id = ? AND status ${USABLE}`).get(recipeId);
		if (!exists) throw new PlanError('plan.errRecipe');
		const { n, last } = d
			.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(position), -1) AS last FROM plan_entries WHERE day = ?')
			.get(day) as { n: number; last: number };
		if (n >= MAX_PER_DAY) throw new PlanError('plan.errFull');
		return Number(
			d
				.prepare('INSERT INTO plan_entries (day, position, recipe_id, added_by_id, servings) VALUES (?, ?, ?, ?, ?)')
				.run(day, last + 1, recipeId, personId, servings).lastInsertRowid
		);
	})();
}

export function removePlanEntry(id: number) {
	db().prepare('DELETE FROM plan_entries WHERE id = ?').run(id);
}

/** Portionen für einen Eintrag festlegen; null = wie im Rezept. */
export function setPlanServings(id: number, servings: number | null) {
	checkServings(servings);
	db().prepare('UPDATE plan_entries SET servings = ? WHERE id = ?').run(servings, id);
}

/** Auswahl für „Rezept hinzufügen“: alle fertigen bzw. erkannten Rezepte, Titel in der Sprache der Person. */
export function plannableRecipes(lang: string): { id: number; title: string }[] {
	return db()
		.prepare(
			`SELECT r.id, c.title FROM recipes r JOIN recipe_content c ON ${contentOn(lang)}
			 WHERE r.status ${USABLE} ORDER BY c.title COLLATE NOCASE`
		)
		.all() as { id: number; title: string }[];
}
