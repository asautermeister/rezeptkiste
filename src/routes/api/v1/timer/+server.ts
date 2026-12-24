import { runningTimers } from '#lib/server/api-data.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { RequestHandler } from './$types';

/** Laufende Backphasen aller Personen; `now` gleicht abweichende Uhren aus. */
export const GET: RequestHandler = ({ url }) => {
	requireFeature('api');
	requireFeature('backen');
	return Response.json({ now: new Date().toISOString(), timers: runningTimers(url.origin) });
};
