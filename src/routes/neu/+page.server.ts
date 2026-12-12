import { fail, redirect } from '@sveltejs/kit';
import { enqueueExtraction, enqueueImport, MAX_PASTE_CHARS } from '#lib/server/jobs.ts';
import { savePhoto } from '#lib/server/photos.ts';
import { createImportRecipe, createPendingRecipe, listOrigins, saveRecipe } from '#lib/server/recipes.ts';
import { ImportError, loadRecipePage, parseUrl } from '#lib/server/webimport.ts';
import type { Actions, PageServerLoad } from './$types';

/** Erste Internetadresse in einem Text (beim Teilen steckt der Link oft im Text statt im url-Feld). */
function firstUrl(...values: (string | null)[]) {
	for (const v of values) {
		const m = v?.match(/https?:\/\/[^\s<>"']+/i);
		if (m) return m[0];
	}
	return '';
}

export const load: PageServerLoad = ({ url }) => {
	const p = url.searchParams;
	const sharedUrl = firstUrl(p.get('url'), p.get('text'), p.get('title'));
	// Markierten Text geteilt (nicht nur einen Link)? Dann gleich ins Textfeld.
	const text = (p.get('text') ?? '').replace(sharedUrl, '').trim();
	const sharedText = text.length > 80 ? text.slice(0, MAX_PASTE_CHARS) : '';
	return { origins: listOrigins(), sharedUrl, sharedText, pasteOpen: sharedText !== '' || p.has('einfuegen') };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const by = locals.user!.name;
		const form = await request.formData();

		const link = String(form.get('url') ?? '').trim();
		const pasted = String(form.get('text') ?? '').trim();
		if (form.has('url') || form.has('text')) {
			const back = { link, pasted };
			if (!link && !pasted) return fail(400, { ...back, linkError: 'Bitte einen Link oder den Rezepttext einfügen.' });
			if (pasted && pasted.length < 40) return fail(400, { ...back, linkError: 'Der eingefügte Text ist zu kurz für ein Rezept.' });
			if (pasted.length > MAX_PASTE_CHARS) return fail(400, { ...back, linkError: 'Der eingefügte Text ist zu lang (max. 30 000 Zeichen).' });
			let url: URL | null = null;
			if (link) {
				try {
					url = parseUrl(firstUrl(link) || link);
				} catch (err) {
					return fail(400, { ...back, linkError: err instanceof ImportError ? err.message : 'Ungültiger Link.' });
				}
			}
			if (url && !pasted) {
				// Seite gleich hier laden: Ist sie gesperrt oder kaputt, entsteht kein Rezept –
				// stattdessen bleibt das Formular mit Fehlermeldung und offenem Textfeld stehen.
				let page;
				try {
					page = await loadRecipePage(url.href);
				} catch (err) {
					if (!(err instanceof ImportError)) console.error('Link-Import fehlgeschlagen:', err);
					const msg = err instanceof ImportError ? err.message : 'Die Seite konnte nicht geladen werden.';
					return fail(400, { ...back, linkError: msg, pasteOpen: true });
				}
				const { text, author, siteName, imageUrl } = page;
				const id = createImportRecipe(page.url, by);
				enqueueImport(id, { url: page.url, page: { text, author, siteName, imageUrl }, createdBy: by });
				redirect(303, `/rezept/${id}`);
			}
			const id = createImportRecipe(url?.href ?? null, by);
			enqueueImport(id, { url: url?.href ?? null, text: pasted || null, createdBy: by });
			redirect(303, `/rezept/${id}`);
		}

		const files = form.getAll('photos').filter((f): f is File => f instanceof File && f.size > 0);
		const source = String(form.get('source') ?? '').trim() || null;
		const page = String(form.get('page') ?? '').trim() || null;
		const origin = String(form.get('origin') ?? '').trim().slice(0, 100) || null;

		if (files.length === 0) {
			if (form.get('manual') === '1') {
				const id = createPendingRecipe([], by, origin);
				saveRecipe(
					id,
					{
						title: 'Neues Rezept',
						description: null,
						servings_qty: null,
						servings_unit: null,
						prep_min: null,
						cook_min: null,
						rest_min: null,
						source_text: source,
						source_url: null,
						origin,
						course: null,
						ingredients: [],
						steps: [],
						notes: null,
						tags: []
					},
					{ status: 'review', by }
				);
				redirect(303, `/rezept/${id}/bearbeiten`);
			}
			return fail(400, { error: 'Bitte mindestens ein Foto auswählen.' });
		}
		if (files.length > 10) return fail(400, { error: 'Maximal 10 Fotos auf einmal.' });

		const photoIds: number[] = [];
		try {
			for (const f of files) photoIds.push((await savePhoto(f, { uploadedBy: by, page })).id);
		} catch (err) {
			return fail(400, { error: err instanceof Error ? err.message : 'Upload fehlgeschlagen.' });
		}
		const id = createPendingRecipe(photoIds, by, origin);
		enqueueExtraction(id, { photoIds, createdBy: by, cookbook: source, page, origin });
		redirect(303, `/rezept/${id}`);
	}
};
