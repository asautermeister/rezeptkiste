import { error } from '@sveltejs/kit';
import { msg } from '#lib/i18n/messages.ts';
import { getImportVersion, getRecipe } from '#lib/server/recipes.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const recipe = getRecipe(Number(params.id));
	const version = recipe && getImportVersion(recipe.id);
	if (!recipe || !version) error(404, msg(locals.uiLang, 'Rezept nicht gefunden'));
	return { id: recipe.id, source_url: recipe.source_url, photos: recipe.photos.length > 0, version };
};
