import { error } from '@sveltejs/kit';
import { getRecipe } from '#lib/server/recipes.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const recipe = getRecipe(Number(params.id));
	if (!recipe || (recipe.status !== 'ready' && recipe.status !== 'review')) error(404, 'Rezept nicht gefunden');
	return { id: recipe.id, title: recipe.title };
};
