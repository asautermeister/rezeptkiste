import { suggestion } from '#lib/server/api-data.ts';
import { requireFeature } from '#lib/server/features.ts';
import { drawOptions } from '#lib/server/recipes.ts';
import type { RequestHandler } from './$types';

/** „Was koche ich heute?“: bei jedem Abruf ein zufälliges Hauptgericht, Filter wie beim Würfeln in der App. */
export const GET: RequestHandler = ({ url }) => {
	requireFeature('api');
	requireFeature('wuerfeln');
	return Response.json({ now: new Date().toISOString(), ...suggestion(drawOptions(url.searchParams), url.origin) });
};
