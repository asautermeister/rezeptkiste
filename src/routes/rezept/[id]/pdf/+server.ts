import { error } from '@sveltejs/kit';
import { msg } from '#lib/i18n/messages.ts';
import { recipePdf } from '#lib/server/pdf.ts';
import { getRecipe, viewLang } from '#lib/server/recipes.ts';
import { isUsable } from '#lib/status.ts';
import type { RequestHandler } from './$types';

/** Dateiname für den Download: Umlaute bleiben über filename*, ASCII-Ersatz für alte Programme. */
function fileNames(title: string) {
	const base = title.replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Rezept';
	const ascii = base
		.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
		.replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')
		.replace(/[^\x20-\x7e]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	return `filename="${ascii}.pdf"; filename*=UTF-8''${encodeURIComponent(base + '.pdf')}`;
}

export const GET: RequestHandler = async ({ params, url, locals }) => {
	const asked = url.searchParams.get('sprache');
	const recipe = getRecipe(Number(params.id), viewLang(Number(params.id), asked, locals.user?.lang));
	if (!recipe || !isUsable(recipe.status)) error(404, msg(locals.uiLang, 'Rezept nicht gefunden'));
	const p = Number(url.searchParams.get('portionen'));
	const servings = Number.isFinite(p) && p >= 1 && p <= 999 ? p : null;
	const system = url.searchParams.get('einheiten') === 'metrisch' ? 'metric' : 'original';
	const pdf = await recipePdf(recipe, { servings, system }, { by: locals.user?.name });
	const disposition = url.searchParams.has('download') ? 'attachment' : 'inline';
	return new Response(new Uint8Array(pdf), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Length': String(pdf.length),
			'Content-Disposition': `${disposition}; ${fileNames(recipe.title)}`,
			'Cache-Control': 'private, no-store'
		}
	});
};
