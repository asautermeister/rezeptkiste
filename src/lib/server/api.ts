/**
 * Schnittstelle /api/v1 für andere Programme (z. B. Home Assistant): nur lesen, eigener Zugang.
 * Zugriffstokens gelten ausschließlich hier, Browser-Sitzungen gelten hier nicht (siehe hooks.server.ts).
 * Gespeichert wird nur der Hash eines Tokens; das Token selbst wird beim Anlegen einmal gezeigt.
 */
import crypto from 'node:crypto';
import type { RequestEvent } from '@sveltejs/kit';
import { db } from './db.ts';
import { featureEnabled } from './features.ts';
import { rateLimiter } from './session.ts';

/** Neue Felder dürfen dazukommen; alles andere braucht eine neue Fassung unter /api/v2. */
export const API_VERSION = 1;
export const MAX_TOKENS = 20;
const MAX_NAME = 60;
/** Anfragen je Token und Minute */
const PER_MINUTE = 120;

export interface ApiToken {
	id: number;
	name: string;
	created_by: string | null;
	created_at: string;
	last_used_at: string | null;
}

// Das Token ist zufällig (256 Bit) – anders als bei Passwörtern genügt ein einfacher Hash
const hash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export function listTokens(): ApiToken[] {
	return db()
		.prepare(
			`SELECT t.id, t.name, p.name AS created_by, t.created_at, t.last_used_at
			FROM api_tokens t LEFT JOIN persons p ON p.id = t.created_by_id ORDER BY t.created_at DESC, t.id DESC`
		)
		.all() as ApiToken[];
}

/** Legt ein Token an und gibt es zurück – danach ist es nicht mehr lesbar. */
export function createToken(name: string, personId: number): { token: string; name: string } | { error: string } {
	const clean = name.trim().replace(/\s+/g, ' ');
	if (!clean) return { error: 'Bitte gib dem Token einen Namen.' };
	if (clean.length > MAX_NAME) return { error: `Der Name ist zu lang (max. ${MAX_NAME} Zeichen).` };
	const { n } = db().prepare('SELECT count(*) AS n FROM api_tokens').get() as { n: number };
	if (n >= MAX_TOKENS) return { error: `Mehr als ${MAX_TOKENS} Tokens gehen nicht – bitte erst eins widerrufen.` };
	const token = `rk_${crypto.randomBytes(32).toString('base64url')}`;
	db().prepare('INSERT INTO api_tokens (name, hash, created_by_id) VALUES (?, ?, ?)').run(clean, hash(token), personId);
	return { token, name: clean };
}

export function revokeToken(id: number) {
	db().prepare('DELETE FROM api_tokens WHERE id = ?').run(id);
}

/** Feste Kennung dieser Installation (Migration 15) – bleibt beim Umzug und nach einem Backup gleich. */
export function installationId(): string {
	return (db().prepare(`SELECT value FROM settings WHERE key = 'installation_id'`).get() as { value: string }).value;
}

function findToken(header: string | null): number | null {
	const token = header?.match(/^Bearer +(\S{1,200})$/i)?.[1];
	if (!token) return null;
	const row = db().prepare('SELECT id FROM api_tokens WHERE hash = ?').get(hash(token)) as { id: number } | undefined;
	return row?.id ?? null;
}

const errorResponse = (status: number, code: string, message: string, headers: Record<string, string> = {}) =>
	Response.json({ error: { code, message } }, { status, headers });

// Bremse für falsche Tokens je IP. Ein gültiges Token kommt trotzdem durch: Hinter einem Proxy
// teilen sich sonst alle die Sperre, und erraten lässt sich ein Token ohnehin nicht.
const wrongTokens = rateLimiter(20);

const usage = new Map<number, { minute: number; count: number }>();
function overLimit(id: number) {
	const minute = Math.floor(Date.now() / 60_000);
	const u = usage.get(id);
	if (!u || u.minute !== minute) {
		usage.set(id, { minute, count: 1 });
		return false;
	}
	return ++u.count > PER_MINUTE;
}

/** Zugang prüfen: null = darf weiter, sonst die fertige Fehlerantwort. */
function deny(event: RequestEvent): Response | null {
	if (!featureEnabled('api')) return errorResponse(404, 'not_found', 'Not found');
	const id = findToken(event.request.headers.get('authorization'));
	if (id === null) {
		let ip = 'unbekannt';
		try {
			ip = event.getClientAddress();
		} catch {
			// ohne Proxy-Header – gemeinsames Limit
		}
		if (!wrongTokens.allowed(ip)) return errorResponse(429, 'too_many_requests', 'Too many failed attempts', { 'Retry-After': '900' });
		wrongTokens.fail(ip);
		return errorResponse(401, 'unauthorized', 'Missing or invalid access token', { 'WWW-Authenticate': 'Bearer' });
	}
	if (overLimit(id)) return errorResponse(429, 'too_many_requests', 'Too many requests', { 'Retry-After': '60' });
	if (event.request.method !== 'GET' && event.request.method !== 'HEAD') {
		return errorResponse(405, 'method_not_allowed', 'This API is read-only', { Allow: 'GET, HEAD' });
	}
	if (!event.route.id?.startsWith('/api/')) return errorResponse(404, 'not_found', 'Not found');
	// „zuletzt benutzt“ höchstens alle 10 Minuten schreiben
	db()
		.prepare(`UPDATE api_tokens SET last_used_at = datetime('now') WHERE id = ? AND (last_used_at IS NULL OR last_used_at < datetime('now', '-10 minutes'))`)
		.run(id);
	return null;
}

/** Jede Anfrage unter /api/ – Fehler kommen immer als JSON, nie als HTML-Seite oder Umleitung. */
export async function handleApi(event: RequestEvent, resolve: () => Response | Promise<Response>): Promise<Response> {
	let response = deny(event) ?? (await resolve());
	if (response.status >= 400 && !response.headers.get('content-type')?.startsWith('application/json')) {
		response =
			response.status === 404
				? errorResponse(404, 'not_found', 'Not found')
				: errorResponse(response.status, 'error', response.status >= 500 ? 'Internal error' : 'Request failed');
	}
	response.headers.set('Cache-Control', 'no-store');
	response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	return response;
}
