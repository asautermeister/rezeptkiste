import { error } from '@sveltejs/kit';
import { msg } from '#lib/i18n/messages.ts';
import { getRecipe, viewLang } from '#lib/server/recipes.ts';
import { isUsable } from '#lib/status.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url, locals }) => {
	const asked = url.searchParams.get('sprache');
	const recipe = getRecipe(Number(params.id), viewLang(Number(params.id), asked, locals.user?.lang));
	if (!recipe || !isUsable(recipe.status)) error(404, msg(locals.uiLang, 'Rezept nicht gefunden'));
	return { id: recipe.id, title: recipe.title };
};
