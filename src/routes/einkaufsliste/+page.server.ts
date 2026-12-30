import { fail, redirect } from '@sveltejs/kit';
import { translate } from '#lib/i18n/index.ts';
import { addDays, combineIngredients, planFactor, isDay, today } from '#lib/plan.ts';
import { plannableRecipes, planEntries } from '#lib/server/plan.ts';
import { isUsable } from '#lib/status.ts';
import { getRecipe } from '#lib/server/recipes.ts';
import { IngredientListSchema } from '#lib/ingredient-list.ts';
import { shoppingLists } from '#lib/server/shopping.ts';
import { availableTargets, findTarget, type TextKey } from '#lib/server/shopping-targets.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

const MAX_DAYS = 14;
const MAX_RECIPES = 20;

function parseDays(v: string | null) {
	const n = Math.round(Number(v));
	return Number.isFinite(n) && n >= 1 && n <= MAX_DAYS ? n : 7;
}

/** Direkt gewählte Rezepte: ?rezept=41&portionen=6&rezept=12&portionen= (paarweise, Portionen leer = wie im Rezept) */
function chosenRecipes(q: URLSearchParams, lang: string) {
	const servings = q.getAll('portionen').map(Number);
	const seen = new Set<number>();
	return q.getAll('rezept').flatMap((v, i) => {
		const id = Number(v);
		if (!v || !Number.isInteger(id) || seen.has(id) || seen.size >= MAX_RECIPES) return [];
		const r = getRecipe(id, lang);
		if (!r || !isUsable(r.status)) return [];
		seen.add(id);
		const n = servings[i];
		return [{ id, title: r.title, servings: n > 0 && n <= 1000 ? n : null, recipe_servings: r.servings_qty, servings_unit: r.servings_unit, ingredients: r.ingredients }];
	});
}

/** Checkliste: alle Zutaten der geplanten Rezepte von „von“ an für „tage“ Tage – oder der mit „rezept“ gewählten. */
export const load: PageServerLoad = ({ url, locals }) => {
	requireFeature('einkaufsliste');
	const von = url.searchParams.get('von');
	const from = isDay(von) ? von : today();
	const days = parseDays(url.searchParams.get('tage'));
	const to = addDays(from, days - 1);
	const lang = locals.user!.lang;
	const direct = url.searchParams.has('rezept') ? chosenRecipes(url.searchParams, lang) : null;
	const planned = direct ? [] : planEntries(from, to, lang);
	const entries = direct ?? planned;
	return {
		from,
		to,
		days,
		maxDays: MAX_DAYS,
		lang,
		/** null = Quelle ist der Wochenplan */
		recipes: direct?.map(({ ingredients: _, ...r }) => r) ?? null,
		choices: direct && direct.length < MAX_RECIPES ? plannableRecipes(lang).filter((r) => !direct.some((x) => x.id === r.id)) : [],
		recipeCount: entries.length,
		dayCount: new Set(planned.map((e) => e.day)).size,
		items: combineIngredients(
			entries.map((e) => ({
				title: e.title,
				ingredients: e.ingredients,
				factor: planFactor(e.servings, e.recipe_servings)
			}))
		),
		lists: shoppingLists(),
		targets: availableTargets()
	};
};

export const actions: Actions = {
	/** Standardisierte Zutatenliste (was nicht abgehakt ist) an ein Ziel auf dem Server übergeben. */
	send: async ({ request, locals }) => {
		const t = (k: TextKey) => translate(locals.uiLang, k);
		const form = await request.formData();
		const target = findTarget(String(form.get('target') ?? ''));
		if (!target) return fail(400, { shopError: t('shop.errTarget') });
		let raw: unknown;
		try {
			raw = JSON.parse(String(form.get('list') ?? ''));
		} catch {
			return fail(400, { shopError: t('shop.errList') });
		}
		// leerer Name: der vorgeschlagene aus der Liste bleibt
		const title = String(form.get('title') ?? '').trim();
		if (title && raw && typeof raw === 'object') (raw as { title: string }).title = title.slice(0, 100);
		const parsed = IngredientListSchema.safeParse(raw);
		if (!parsed.success) {
			const empty = Array.isArray((raw as { items?: unknown[] })?.items) && !(raw as { items: unknown[] }).items.length;
			return fail(400, { shopError: t(empty ? 'shop.errEmpty' : 'shop.errList') });
		}
		const into = Number(form.get('into')) || null;
		const result = await target.send(parsed.data, { personId: locals.user!.id, uiLang: locals.uiLang, into });
		if (!result.ok) return fail(502, { shopError: result.message });
		if ('redirect' in result) redirect(303, result.redirect);
		return { sent: t(result.message) };
	}
};
