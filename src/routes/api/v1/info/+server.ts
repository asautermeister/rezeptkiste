import { API_VERSION, installationId } from '#lib/server/api.ts';
import { featureEnabled, requireFeature } from '#lib/server/features.ts';
import type { RequestHandler } from './$types';

/** Wer bin ich? Zum Einrichten in Home Assistant: feste Kennung, Versionen, eingeschaltete Funktionen. */
export const GET: RequestHandler = () => {
	requireFeature('api');
	return Response.json({
		installation_id: installationId(),
		name: 'Rezeptkiste',
		version: __APP_VERSION__,
		api_version: API_VERSION,
		now: new Date().toISOString(),
		features: {
			backen: featureEnabled('backen'),
			wochenplan: featureEnabled('wochenplan'),
			einkaufsliste: featureEnabled('einkaufsliste')
		}
	});
};
