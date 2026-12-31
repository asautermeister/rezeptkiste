/**
 * Schnittstelle /api/v1 für andere Programme (z. B. Home Assistant) und /api/mcp für eine KI: nur lesen, eigener Zugang.
 * Zugriffstokens gelten ausschließlich hier, Browser-Sitzungen gelten hier nicht (siehe hooks.server.ts).
 * Gespeichert wird nur der Hash eines Tokens; das Token selbst wird beim Anlegen einmal gezeigt.
 */
import crypto from 'node:crypto';
import type { RequestEvent } from '@sveltejs/kit';
import { API_SCOPES, isApiScope, type ApiScope } from '#lib/api-scopes.ts';
import { FEATURES, type Feature } from '#lib/features.ts';
import { db } from './db.ts';
import { featureEnabled } from './features.ts';
import { rateLimiter } from './session.ts';

/** Neue Felder dürfen dazukommen; alles andere braucht eine neue Fassung unter /api/v2. */
export const API_VERSION = 1;
export const MAX_TOKENS = 20;
const MAX_NAME = 60;
/**
 * Welche Adresse braucht welchen Bereich? null = jedes gültige Token, mehrere = einer davon genügt. Was hier fehlt, antwortet mit 404 –
 * eine neue Adresse ist damit erst erreichbar, wenn jemand ihren Bereich festgelegt hat.
 */
const ROUTES: Record<string, ApiScope[] | null> = {
	'/api/v1/info': null,
	'/api/v1/wochenplan': ['wochenplan'],
	'/api/v1/timer': ['backen', 'kochen'],
	'/api/v1/einkaufsliste': ['einkaufsliste'],
	'/api/v1/vorschlag': ['wuerfeln'],
	'/api/v1/status': ['status'],
	'/api/mcp': ['rezepte', 'wochenplan']
};
/** Hier kommen die Fragen per POST – gelesen wird trotzdem nur */
const POST_ROUTES = new Set(['/api/mcp']);
/** Bereiche heißen wie die Funktionen: Was ausgeschaltet ist, gibt es auch hier nicht. */
const scopeOn = (scope: ApiScope) => !Object.hasOwn(FEATURES, scope) || featureEnabled(scope as Feature);

/** Anfragen je Token und Minute */
const PER_MINUTE = 120;

export interface ApiToken {
	id: number;
	name: string;
	scopes: ApiScope[];
	created_by: string;
	/** Wer es angelegt hat, ist gesperrt oder kein Admin mehr – das Token gilt dann nicht */
	inactive: boolean;
	created_at: string;
	last_used_at: string | null;
}

// Das Token ist zufällig (256 Bit) – anders als bei Passwörtern genügt ein einfacher Hash
const hash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** Ein Token gilt nur, solange die Person, die es angelegt hat, Admin und nicht gesperrt ist. */
const ACTIVE = `p.disabled = 0 AND p.role = 'admin'`;
const parseScopes = (v: string) => v.split(',').filter(isApiScope);

export function listTokens(): ApiToken[] {
	const rows = db()
		.prepare(
			`SELECT t.id, t.name, t.scopes, p.name AS created_by, NOT (${ACTIVE}) AS inactive, t.created_at, t.last_used_at
			FROM api_tokens t JOIN persons p ON p.id = t.created_by_id ORDER BY t.id DESC`
		)
		.all() as (Omit<ApiToken, 'scopes' | 'inactive'> & { scopes: string; inactive: number })[];
	return rows.map((t) => ({ ...t, scopes: parseScopes(t.scopes), inactive: !!t.inactive }));
}

/** Hashes der Tokens, die gerade gelten – für das Einspielen eines Backups */
export const activeTokenHashes = () =>
	(db().prepare(`SELECT t.hash FROM api_tokens t JOIN persons p ON p.id = t.created_by_id WHERE ${ACTIVE}`).all() as { hash: string }[]).map((x) => x.hash);

/** Alle Bereiche, die gerade irgendein gültiges Token lesen darf */
export const activeTokenScopes = () =>
	new Set((db().prepare(`SELECT t.scopes FROM api_tokens t JOIN persons p ON p.id = t.created_by_id WHERE ${ACTIVE}`).all() as { scopes: string }[]).flatMap((x) => parseScopes(x.scopes)));

/** Legt ein Token an und gibt es zurück – danach ist es nicht mehr lesbar. */
export function createToken(name: string, scopes: string[], person: { id: number; name: string }): { token: string; name: string } | { error: string } {
	// Steuerzeichen raus: Der Name steht auch im Log
	const clean = name.replace(/\p{C}/gu, ' ').trim().replace(/\s+/g, ' ');
	if (!clean) return { error: 'Bitte gib dem Token einen Namen.' };
	if (clean.length > MAX_NAME) return { error: `Der Name ist zu lang (max. ${MAX_NAME} Zeichen).` };
	const allowed = API_SCOPES.filter((x) => scopes.includes(x));
	if (!allowed.length) return { error: 'Bitte mindestens einen Bereich auswählen.' };
	const { n } = db().prepare('SELECT count(*) AS n FROM api_tokens').get() as { n: number };
	if (n >= MAX_TOKENS) return { error: `Mehr als ${MAX_TOKENS} Tokens gehen nicht – bitte erst eins widerrufen.` };
	// Der Anfang macht ein versehentlich veröffentlichtes Token erkennbar und durchsuchbar
	const token = `rezeptkiste_${crypto.randomBytes(32).toString('base64url')}`;
	db().prepare('INSERT INTO api_tokens (name, hash, scopes, created_by_id) VALUES (?, ?, ?, ?)').run(clean, hash(token), allowed.join(','), person.id);
	console.log(`Schnittstelle: Token „${clean}“ (${allowed.join(', ')}) angelegt von ${person.name}`);
	return { token, name: clean };
}

export function revokeToken(id: number, by: string) {
	const t = db().prepare('DELETE FROM api_tokens WHERE id = ? RETURNING name').get(id) as { name: string } | undefined;
	if (t) console.log(`Schnittstelle: Token „${t.name}“ widerrufen von ${by}`);
}

/** Feste Kennung dieser Installation (Migration 15) – bleibt beim Umzug und nach einem Backup gleich. */
export function installationId(): string {
	return (db().prepare(`SELECT value FROM settings WHERE key = 'installation_id'`).get() as { value: string }).value;
}

function findToken(header: string | null): { id: number; scopes: ApiScope[] } | null {
	const token = header?.match(/^Bearer +(\S{1,200})$/i)?.[1];
	if (!token) return null;
	const row = db()
		.prepare(`SELECT t.id, t.scopes FROM api_tokens t JOIN persons p ON p.id = t.created_by_id WHERE t.hash = ? AND ${ACTIVE}`)
		.get(hash(token)) as { id: number; scopes: string } | undefined;
	return row ? { id: row.id, scopes: parseScopes(row.scopes) } : null;
}

export const errorResponse = (status: number, code: string, message: string, headers: Record<string, string> = {}) =>
	Response.json({ error: { code, message } }, { status, headers });

// Bremse für falsche Tokens je IP. Ein gültiges Token kommt trotzdem durch: Hinter einem Proxy
// teilen sich sonst alle die Sperre, und erraten lässt sich ein Token ohnehin nicht.
const WRONG_MAX = 20;
const wrongTokens = rateLimiter(WRONG_MAX);
/** IPv6-Anschlüsse haben unzählige Adressen – darum zählt das /64-Netz, sonst ließe sich die Bremse umgehen. */
export function clientKey(ip: string) {
	if (!ip.includes(':') || /^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(ip)) return ip;
	const [head, tail] = ip.split('%')[0].split('::');
	const h = head ? head.split(':') : [];
	const rest = tail ? tail.split(':') : [];
	const full = tail === undefined ? h : [...h, ...Array<string>(Math.max(0, 8 - h.length - rest.length)).fill('0'), ...rest];
	return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
}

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
	const found = findToken(event.request.headers.get('authorization'));
	if (!found) {
		let ip = 'unbekannt';
		try {
			ip = clientKey(event.getClientAddress());
		} catch {
			// ohne Proxy-Header – gemeinsames Limit
		}
		if (!wrongTokens.allowed(ip)) return errorResponse(429, 'too_many_requests', 'Too many failed attempts', { 'Retry-After': '900' });
		wrongTokens.fail(ip);
		if (!wrongTokens.allowed(ip)) console.warn(`Schnittstelle: ${WRONG_MAX} falsche oder fehlende Tokens von ${ip} – 15 Minuten gesperrt`);
		return errorResponse(401, 'unauthorized', 'Missing or invalid access token', { 'WWW-Authenticate': 'Bearer' });
	}
	if (overLimit(found.id)) return errorResponse(429, 'too_many_requests', 'Too many requests', { 'Retry-After': '60' });
	const route = event.route.id ?? '';
	const methods = POST_ROUTES.has(route) ? ['POST'] : ['GET', 'HEAD'];
	if (!methods.includes(event.request.method)) {
		return errorResponse(405, 'method_not_allowed', 'This API is read-only', { Allow: methods.join(', ') });
	}
	if (!Object.hasOwn(ROUTES, route)) return errorResponse(404, 'not_found', 'Not found');
	const needed = ROUTES[route];
	if (needed) {
		const allowed = needed.filter((x) => found.scopes.includes(x));
		if (!allowed.length) return errorResponse(403, 'forbidden', `This token has no access to "${needed.join('" or "')}"`);
		if (!allowed.some(scopeOn)) return errorResponse(404, 'not_found', 'Not found');
	}
	event.locals.apiScopes = found.scopes;
	// „zuletzt benutzt“ höchstens alle 10 Minuten schreiben
	db()
		.prepare(`UPDATE api_tokens SET last_used_at = datetime('now') WHERE id = ? AND (last_used_at IS NULL OR last_used_at < datetime('now', '-10 minutes'))`)
		.run(found.id);
	return null;
}

/** Jede Anfrage unter /api/ – Fehler kommen immer als JSON, nie als HTML-Seite oder Umleitung. */
export async function handleApi(event: RequestEvent, resolve: () => Response | Promise<Response>): Promise<Response> {
	let response: Response;
	try {
		response = deny(event) ?? (await resolve());
	} catch (err) {
		console.error('Schnittstelle:', err);
		response = errorResponse(500, 'error', 'Internal error');
	}
	if (response.status >= 400 && !response.headers.get('content-type')?.startsWith('application/json')) {
		response =
			response.status === 404
				? errorResponse(404, 'not_found', 'Not found')
				: errorResponse(response.status, 'error', response.status >= 500 ? 'Internal error' : 'Request failed');
	}
	response.headers.set('Cache-Control', 'no-store');
	response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	// Antworten sind Daten, keine Seiten: nicht einbetten, nichts ausführen, nicht für fremde Webseiten
	response.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('Referrer-Policy', 'no-referrer');
	response.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
	return response;
}
