import { error } from '@sveltejs/kit';
import { FEATURES, type Feature, type Features } from '#lib/features.ts';
import { SETTING_FIELDS, SETTING_SECTIONS, type SettingField } from '#lib/settings-schema.ts';
import { setting } from './settings.ts';

const on = (v: string | undefined) => v === '1' || v === 'true';

/** Hat das Feld einen Standard, der „an“ sein kann? Dann wird „aus“ ausdrücklich als 0 gespeichert. */
export const hasDefault = (f: SettingField) => f.defaultOn !== undefined || !!f.defaultFrom;

/** Wirksamer Wert eines Schalters: gespeichert/Umgebung, sonst der Standard des Feldes. */
export function switchOn(f: SettingField): boolean {
	const v = setting(f.key);
	if (v !== undefined) return on(v);
	if (f.defaultFrom) return f.defaultFrom.some((k) => setting(k) !== undefined);
	return f.defaultOn ?? false;
}

const fieldOf = (key: string) => SETTING_FIELDS.find((f) => f.key === key)!;

export function featureEnabled(feature: Feature): boolean {
	// Die Einkaufsliste entsteht aus dem Wochenplan – ohne ihn gibt es sie nicht
	if (feature === 'einkaufsliste' && !featureEnabled('wochenplan')) return false;
	// Der MCP-Server nutzt die Tokens der Schnittstelle
	if (feature === 'mcp' && !featureEnabled('api')) return false;
	return switchOn(fieldOf(FEATURES[feature]));
}

export function features(): Features {
	return Object.fromEntries(Object.keys(FEATURES).map((k) => [k, featureEnabled(k as Feature)])) as Features;
}

/** In load/GET aufrufen: ausgeschaltete Funktion → 404 mit der normalen Fehlerseite. */
export function requireFeature(feature: Feature) {
	if (!featureEnabled(feature)) error(404, 'Nicht gefunden');
}

/** Einstellungs-Abschnitte, deren Funktion aus ist – in Navigation und Einrichtung ausgeblendet. */
export function hiddenSections(): string[] {
	return SETTING_SECTIONS.filter((x) => x.feature && !switchOn(fieldOf(x.feature))).map((x) => x.id);
}
