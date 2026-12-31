/**
 * Funktionen, die sich in der Verwaltung ein- und ausschalten lassen. Der Schlüssel ist die
 * Einstellung (wie die Umgebungsvariable). Ausgeschaltet verschwinden Menüs und Knöpfe, die Routen
 * antworten mit 404 – gespeicherte Daten bleiben erhalten.
 */
export const FEATURES = {
	backen: 'FEATURE_BACKEN',
	reste: 'FEATURE_RESTE',
	wuerfeln: 'FEATURE_WUERFELN',
	oeffentlich: 'PUBLIC_RECIPES',
	pocketid: 'FEATURE_POCKETID',
	mealie: 'FEATURE_MEALIE',
	wochenplan: 'FEATURE_WOCHENPLAN',
	einkaufsliste: 'FEATURE_EINKAUFSLISTE',
	json: 'FEATURE_JSON',
	nachtbackup: 'FEATURE_NACHTBACKUP',
	api: 'FEATURE_API',
	mcp: 'FEATURE_MCP'
} as const;

export type Feature = keyof typeof FEATURES;
export type Features = Record<Feature, boolean>;

/** Zu welcher Funktion gehört dieser Pfad? (null = zu keiner, immer erreichbar) */
export function featureOfPath(path: string): Feature | null {
	if (path === '/backen' || path.startsWith('/backen/') || /^\/rezept\/[^/]+\/backen(\/|$)/.test(path)) return 'backen';
	if (path === '/reste' || path.startsWith('/reste/')) return 'reste';
	if (path === '/wuerfeln' || path.startsWith('/wuerfeln/')) return 'wuerfeln';
	if (path === '/wochenplan' || path.startsWith('/wochenplan/')) return 'wochenplan';
	if (path === '/einkaufsliste' || path.startsWith('/einkaufsliste/')) return 'einkaufsliste';
	if (path.startsWith('/verwaltung/rezepte-json/')) return 'json';
	if (path.startsWith('/verwaltung/nachtbackup/')) return 'nachtbackup';
	// Koch-Timer melden die Browser nur für die Schnittstelle
	if (path === '/timer') return 'api';
	if (path === '/api/mcp') return 'mcp';
	if (path === '/api' || path.startsWith('/api/') || path === '/verwaltung/schnittstelle') return 'api';
	return null;
}
