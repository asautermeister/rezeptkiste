import { shoppingList } from '#lib/server/api-data.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { RequestHandler } from './$types';

/** Die neueste Einkaufsliste; `list` ist null, solange es keine gibt. */
export const GET: RequestHandler = ({ url }) => {
	requireFeature('api');
	requireFeature('einkaufsliste');
	return Response.json({ now: new Date().toISOString(), list: shoppingList(url.origin) });
};
