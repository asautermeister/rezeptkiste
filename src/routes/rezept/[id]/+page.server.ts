import { error, fail, redirect } from '@sveltejs/kit';
import { canRetry, enqueueImport, MAX_PASTE_CHARS, retryExtraction } from '#lib/server/jobs.ts';
import { savePhoto } from '#lib/server/photos.ts';
import { deleteRecipe, getRecipe, neighbors, setDishPhoto, setRecipeStatus } from '#lib/server/recipes.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const recipe = getRecipe(Number(params.id));
	if (!recipe) error(404, 'Rezept nicht gefunden');
	return { recipe, canRetry: canRetry(recipe.id, recipe.photos.length), ...neighbors(recipe.id) };
};

export const actions: Actions = {
	retry: ({ params, locals }) => {
		retryExtraction(Number(params.id), locals.user!.name);
	},
	delete: ({ params }) => {
		deleteRecipe(Number(params.id));
		redirect(303, '/');
	},
	/** Übernahme gescheitert (Seite gesperrt): Rezepttext von Hand einfügen, Link bleibt Quelle. */
	paste: async ({ params, request, locals }) => {
		const id = Number(params.id);
		const recipe = getRecipe(id);
		if (!recipe) error(404);
		const text = String((await request.formData()).get('text') ?? '').trim();
		if (text.length < 40) return fail(400, { pasteError: 'Der eingefügte Text ist zu kurz für ein Rezept.', pasted: text });
		if (text.length > MAX_PASTE_CHARS) return fail(400, { pasteError: 'Der Text ist zu lang (max. 30 000 Zeichen).', pasted: text });
		setRecipeStatus(id, 'processing');
		enqueueImport(id, { url: recipe.source_url, text, createdBy: locals.user!.name });
	},
	dish: async ({ params, request, locals }) => {
		const id = Number(params.id);
		if (!getRecipe(id)) error(404);
		// Kamera- und Galerie-Feld heißen beide "photo"; das leere wird mitgeschickt
		const file = (await request.formData()).getAll('photo').find((f) => f instanceof File && f.size > 0);
		if (!(file instanceof File) || file.size === 0) return fail(400, { dishError: 'Bitte ein Foto auswählen.' });
		try {
			const photo = await savePhoto(file, { kind: 'dish', uploadedBy: locals.user!.name });
			setDishPhoto(id, photo.id, locals.user!.name);
		} catch (err) {
			return fail(400, { dishError: err instanceof Error ? err.message : 'Upload fehlgeschlagen.' });
		}
	},
	removeDish: ({ params, locals }) => {
		const id = Number(params.id);
		if (!getRecipe(id)) error(404);
		setDishPhoto(id, null, locals.user!.name);
	}
};
