import { error, fail, redirect } from '@sveltejs/kit';
import { msg } from '#lib/i18n/messages.ts';
import { cleanLabel, parseHM, suggestPhases } from '#lib/bake.ts';
import { startBake } from '#lib/server/bakes.ts';
import { getRecipe } from '#lib/server/recipes.ts';
import { isUsable } from '#lib/status.ts';
import type { Actions, PageServerLoad } from './$types';
import { requireFeature } from '#lib/server/features.ts';

function load_(id: number, lang?: string | null, ui: App.Locals['uiLang'] = 'de') {
	const recipe = getRecipe(id, lang);
	if (!recipe || !isUsable(recipe.status)) error(404, msg(ui, 'Rezept nicht gefunden'));
	return recipe;
}

export const load: PageServerLoad = ({ params, locals }) => {
	requireFeature('backen');
	const r = load_(Number(params.id), locals.user!.lang, locals.uiLang);
	return { recipe: { id: r.id, title: r.title }, phases: suggestPhases(r.steps).map((p) => ({ ...p, text: r.steps[p.step - 1].text })) };
};

export const actions: Actions = {
	default: async ({ params, request, locals }) => {
		const r = load_(Number(params.id), locals.user!.lang, locals.uiLang);
		const form = await request.formData();
		const suggested = suggestPhases(r.steps);
		const phases = [];
		for (const p of suggested) {
			if (form.get(`an-${p.step}`) !== '1') continue;
			const label = cleanLabel(String(form.get(`name-${p.step}`) ?? ''), p.label);
			const seconds = parseHM(String(form.get(`dauer-${p.step}`) ?? ''));
			if (seconds === null) return fail(400, { error: `„${label}“: Dauer bitte als Stunden:Minuten angeben, z. B. 4:30 (höchstens 48 Stunden).` });
			phases.push({ ...p, label, seconds });
		}
		if (!phases.length) return fail(400, { error: 'Mindestens eine Phase auswählen.' });
		const id = startBake(locals.user!.id, r.id, r.title, phases);
		redirect(303, `/backen/${id}`);
	}
};
