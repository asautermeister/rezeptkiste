import { errorResponse } from '#lib/server/api.ts';
import { MAX_DAYS, planDays, planRange } from '#lib/server/api-data.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { RequestHandler } from './$types';

/** Wochenplan von … bis … (einschließlich), ohne Angabe heute und die 6 Tage danach. */
export const GET: RequestHandler = ({ url }) => {
	requireFeature('api');
	requireFeature('wochenplan');
	const range = planRange(url.searchParams.get('von'), url.searchParams.get('bis'));
	if (!range) return errorResponse(400, 'bad_request', `"von" and "bis" must be dates (YYYY-MM-DD) in order, at most ${MAX_DAYS} days`);
	return Response.json({ now: new Date().toISOString(), ...range, days: planDays(range.from, range.to, url.origin) });
};
