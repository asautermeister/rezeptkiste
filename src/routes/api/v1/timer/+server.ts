import { bakeTimers, cookTimers } from '#lib/server/api-data.ts';
import { featureEnabled, requireFeature } from '#lib/server/features.ts';
import type { RequestHandler } from './$types';

/** Laufende Backphasen und Koch-Timer aller Personen, je nach Bereichen des Tokens; `now` gleicht abweichende Uhren aus. */
export const GET: RequestHandler = ({ url, locals }) => {
	requireFeature('api');
	const scopes = locals.apiScopes ?? [];
	const timers = [
		...(scopes.includes('backen') && featureEnabled('backen') ? bakeTimers(url.origin) : []),
		...(scopes.includes('kochen') ? cookTimers(url.origin) : [])
	];
	// ISO-Zeiten in UTC lassen sich als Text sortieren
	timers.sort((a, b) => (a.ends_at < b.ends_at ? -1 : a.ends_at > b.ends_at ? 1 : 0));
	return Response.json({ now: new Date().toISOString(), timers });
};
