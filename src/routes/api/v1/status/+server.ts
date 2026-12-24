import { statusSummary } from '#lib/server/admin-status.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { RequestHandler } from './$types';

/** Läuft alles? Nur Zahlen und Zeiten – Titel und Fehlermeldungen stehen in der Verwaltung. */
export const GET: RequestHandler = () => {
	requireFeature('api');
	return Response.json({ now: new Date().toISOString(), version: __APP_VERSION__, ...statusSummary() });
};
