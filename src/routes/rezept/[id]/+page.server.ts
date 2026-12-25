import { error, fail, redirect } from '@sveltejs/kit';
import { msg } from '#lib/i18n/messages.ts';
import { canRetry, enqueueImport, MAX_PASTE_CHARS, retryExtraction } from '#lib/server/jobs.ts';
import { savePhoto } from '#lib/server/photos.ts';
import { bakeLogCount, runningBakes } from '#lib/server/bakes.ts';
import { featureEnabled } from '#lib/server/features.ts';
import { config } from '#lib/server/config.ts';
import { publicEnabled, shareRecipe, shareState, unshareRecipe } from '#lib/server/public.ts';
import { deleteRecipe, getRecipe, hasImportVersion, missingLanguages, neighbors, setDishPhoto, setRecipeStatus, viewLang } from '#lib/server/recipes.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url, locals }) => {
	// ?sprache=en schaltet nur diese Ansicht um; sonst die Sprache der Person
	const asked = url.searchParams.get('sprache');
	const lang = viewLang(Number(params.id), asked, locals.user!.lang);
	const recipe = getRecipe(Number(params.id), lang);
	if (!recipe) error(404, msg(locals.uiLang, 'Rezept nicht gefunden'));
	return {
		recipe,
		wanted: lang ?? recipe.lang,
		hasImport: hasImportVersion(recipe.id),
		/** eingestellt, aber für dieses Rezept noch nicht (aktuell) übersetzt */
		pendingLanguages: missingLanguages(recipe.id),
		configuredLanguages: config.recipeLanguages,
		/** eigene Backprotokoll-Einträge zu diesem Rezept */
		baked: featureEnabled('backen') ? bakeLogCount(locals.user!.id, recipe.id) : 0,
		/** eigene laufende Backvorgänge (auch zu anderen Rezepten) – zum Wechseln oben auf der Seite */
		bakes: featureEnabled('backen') ? runningBakes(locals.user!.id) : [],
		/** öffentliche Seite: ist das Rezept freigegeben? null = Seite ist aus */
		share: shareState(recipe.id),
		canRetry: canRetry(recipe.id, recipe.photos.length),
		...neighbors(recipe.id, lang ?? locals.user!.lang)
	};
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
	/** Rezept ohne Anmeldung lesbar machen (alle Personen dürfen das) */
	publish: ({ params, locals }) => {
		if (!publicEnabled()) error(404);
		if (!shareRecipe(Number(params.id), locals.user!.id)) return fail(400, { shareFailed: true });
	},
	unpublish: ({ params }) => {
		if (!publicEnabled()) error(404);
		unshareRecipe(Number(params.id));
	},
	removeDish: ({ params, locals }) => {
		const id = Number(params.id);
		if (!getRecipe(id)) error(404);
		setDishPhoto(id, null, locals.user!.name);
	}
};
