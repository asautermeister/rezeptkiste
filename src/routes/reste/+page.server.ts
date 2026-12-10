import { parseHave, rankByLeftovers, STAPLES } from '#lib/leftovers.ts';
import { recipesWithIngredients } from '#lib/server/recipes.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const text = url.searchParams.get('z')?.slice(0, 500) ?? '';
	// Häkchen „Grundzutaten“: ohne Suche standardmäßig an, danach zählt das Formular
	const assumeStaples = url.searchParams.has('z') ? url.searchParams.get('basis') === '1' : true;
	const have = parseHave(text);
	const recipes = recipesWithIngredients();
	const byId = new Map(recipes.map((r) => [r.id, r]));
	const matches = have.length
		? rankByLeftovers(recipes, have, { assumeStaples })
				.slice(0, 50)
				.map((m) => ({ ...m, thumb_photo_id: byId.get(m.id)?.thumb_photo_id ?? null, course: byId.get(m.id)?.course ?? null }))
		: [];
	return { text, have, assumeStaples, matches, staples: STAPLES, total: recipes.length };
};
