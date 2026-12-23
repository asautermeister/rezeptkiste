import crypto from 'node:crypto';
import { db } from './db.ts';
import { sessionSecret } from './secret.ts';

/**
 * Einstellungen aus der Verwaltung. Sie heißen wie die Umgebungsvariablen (z. B. GEMINI_API_KEY) und
 * liegen in der Tabelle settings unter „env:<NAME>“. Reihenfolge: Wert aus der Verwaltung → Umgebungs-
 * variable → Standard. Ein in der Verwaltung gespeicherter leerer Wert heißt „bewusst aus“.
 *
 * Geheimnisse werden mit AES-256-GCM verschlüsselt (Schlüssel aus SESSION_SECRET abgeleitet), das
 * gemeinsame Passwort wird nur als scrypt-Hash abgelegt. Ein Backup der Datenbank allein verrät sie nicht.
 *
 * Notausgang: SETTINGS_SAFE_MODE=1 ignoriert alle Werte aus der Verwaltung (z. B. nach einer
 * PocketID-Einstellung, mit der niemand mehr hineinkommt).
 */

const PREFIX = 'env:';
const ENC = 'enc:v1:';

export type SettingSource = 'verwaltung' | 'konfiguration' | 'standard';

export function safeMode() {
	return ['1', 'true'].includes(process.env.SETTINGS_SAFE_MODE ?? '');
}

let cache: Map<string, string> | undefined;

function stored(): Map<string, string> {
	cache ??= new Map(
		(db().prepare(`SELECT key, value FROM settings WHERE key LIKE 'env:%'`).all() as { key: string; value: string }[]).map((r) => [
			r.key.slice(PREFIX.length),
			r.value
		])
	);
	return cache;
}

function cryptoKey() {
	return Buffer.from(crypto.hkdfSync('sha256', sessionSecret(), 'rezeptkiste', 'einstellungen-v1', 32));
}

function encrypt(plain: string) {
	const iv = crypto.randomBytes(12);
	const c = crypto.createCipheriv('aes-256-gcm', cryptoKey(), iv);
	const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
	return ENC + [iv, c.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

const warned = new Set<string>();

function decrypt(name: string, value: string): string | undefined {
	try {
		const [iv, tag, data] = value.slice(ENC.length).split('.').map((s) => Buffer.from(s, 'base64url'));
		const d = crypto.createDecipheriv('aes-256-gcm', cryptoKey(), iv);
		d.setAuthTag(tag);
		return Buffer.concat([d.update(data), d.final()]).toString('utf8');
	} catch {
		if (!warned.has(name)) {
			warned.add(name);
			console.warn(`Einstellung ${name} lässt sich nicht entschlüsseln (SESSION_SECRET geändert?) – wird ignoriert.`);
		}
		return undefined;
	}
}

/** Einzelnes Geheimnis innerhalb einer Einstellung (KI-Liste) verschlüsseln bzw. lesen; name nur für die Warnung */
export const sealSecret = (plain: string) => encrypt(plain);
export const openSecret = (name: string, value: string) => (value.startsWith(ENC) ? decrypt(name, value) : undefined);

/** Ist der Wert in der Verwaltung gespeichert (und nicht im Notfallmodus abgeschaltet)? */
export function isStored(name: string) {
	return !safeMode() && stored().has(name);
}

/** Wirksamer Wert: Verwaltung vor Umgebungsvariable. undefined = nicht gesetzt (Standard gilt). */
export function setting(name: string): string | undefined {
	if (isStored(name)) {
		const v = stored().get(name)!;
		const plain = v.startsWith(ENC) ? decrypt(name, v) : v;
		return plain === '' ? undefined : plain;
	}
	const env = process.env[name];
	return env === undefined || env === '' ? undefined : env;
}

export function settingSource(name: string): SettingSource {
	if (isStored(name)) return 'verwaltung';
	return process.env[name] ? 'konfiguration' : 'standard';
}

/** Speichern. kind „secret“ = verschlüsselt; „hash“ = Wert ist schon ein Passwort-Hash. Leer = bewusst aus. */
export function saveSetting(name: string, value: string, kind: 'plain' | 'secret' | 'hash' = 'plain') {
	const v = kind === 'secret' && value !== '' ? encrypt(value) : value;
	db()
		.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
		.run(PREFIX + name, v);
	cache = undefined;
	warned.delete(name);
}

/** Nach dem Einspielen eines Backups: gespeicherte Werte neu lesen. */
export function invalidateSettings() {
	cache = undefined;
	warned.clear();
}

/** Wert aus der Verwaltung entfernen – dann gilt wieder die Umgebungsvariable bzw. der Standard. */
export function resetSetting(name: string) {
	db().prepare('DELETE FROM settings WHERE key = ?').run(PREFIX + name);
	cache = undefined;
	warned.delete(name);
}
