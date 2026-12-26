import { cookTimersWanted, parseReport, saveReport } from '#lib/server/cook-timers.ts';
import type { RequestHandler } from './$types';

const MAX_BYTES = 20_000;

/** Der Browser meldet seine Koch-Timer. 404 = will gerade niemand wissen, der Browser hört dann auf. */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return new Response(null, { status: 401 });
	if (!cookTimersWanted()) return new Response(null, { status: 404 });
	// Nur JSON: Das kann eine fremde Webseite nicht ohne Erlaubnis hierher schicken
	if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return new Response(null, { status: 415 });
	// Fehlt die Länge, wird NaN mit nichts verglichen – also ausdrücklich verlangen
	if (!(Number(request.headers.get('content-length') ?? NaN) <= MAX_BYTES)) return new Response(null, { status: 413 });
	const report = parseReport(await request.json().catch(() => null));
	if (!report) return new Response(null, { status: 400 });
	saveReport(locals.user.id, report);
	return new Response(null, { status: 204 });
};
