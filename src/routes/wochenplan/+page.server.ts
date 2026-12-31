import { fail, redirect } from '@sveltejs/kit';
import { addDays, combineIngredients, planFactor, isDay, MAX_PER_DAY, mondayOf, today, weekDays } from '#lib/plan.ts';
import { translate, type UiLang } from '#lib/i18n/index.ts';
import { addPlanEntry, planEntries, plannableRecipes, PlanError, removePlanEntry, setPlanServings } from '#lib/server/plan.ts';
import { parseQty } from '#lib/qty.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, locals }) => {
	requireFeature('wochenplan');
	const now = today();
	const asked = url.searchParams.get('woche');
	const monday = mondayOf(isDay(asked) ? asked : now);
	const days = weekDays(monday);
	const lang = locals.user!.lang;
	const entries = planEntries(days[0], days[6], lang);
	return {
		monday,
		prev: addDays(monday, -7),
		next: addDays(monday, 7),
		thisWeek: mondayOf(now),
		today: now,
		lang,
		max: MAX_PER_DAY,
		recipes: plannableRecipes(lang),
		days: days.map((day) => {
			const list = entries.filter((e) => e.day === day);
			return {
				day,
				entries: list.map(({ ingredients: _, ...e }) => e),
				shopping: combineIngredients(
					list.map((e) => ({
						title: e.title,
						ingredients: e.ingredients,
						factor: planFactor(e.servings, e.recipe_servings)
					}))
				)
			};
		})
	};
};

function planFail(err: unknown, lang: UiLang) {
	if (!(err instanceof PlanError)) throw err;
	return fail(400, { planError: translate(lang, err.key) });
}

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const form = await request.formData();
		const day = String(form.get('day') ?? '');
		const recipe = Number(form.get('recipe'));
		try {
			// Umgerechnete Menge von der Rezeptseite, sonst wie im Rezept
			const servings = form.get('servings');
			addPlanEntry(day, recipe, locals.user!.id, servings ? Number(servings) : null);
		} catch (err) {
			return planFail(err, locals.uiLang);
		}
		// Von der Rezeptseite aus eingeplant: gleich die Woche zeigen
		if (form.get('go')) redirect(303, `/wochenplan?woche=${mondayOf(day)}`);
		return { added: day };
	},
	remove: async ({ request }) => {
		removePlanEntry(Number((await request.formData()).get('id')));
	},
	servings: async ({ request, locals }) => {
		const form = await request.formData();
		// −/+ schicken den neuen Wert als „set“, das Eingabefeld als „servings“
		const raw = String(form.get('set') ?? form.get('servings') ?? '');
		const q = parseQty(raw);
		try {
			setPlanServings(Number(form.get('id')), q === null ? null : Number.isNaN(q) ? -1 : q);
		} catch (err) {
			return planFail(err, locals.uiLang);
		}
	}
};
