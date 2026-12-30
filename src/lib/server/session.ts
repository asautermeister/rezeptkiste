import crypto from 'node:crypto';
import { config } from './config.ts';

export const SESSION_COOKIE = 'rk_session';

/**
 * Sitzung im signierten Cookie: Person-ID und deren Sitzungs-Version.
 * Wird die Version hochgezählt (Passwort geändert, gesperrt), sind alle alten Cookies ungültig.
 * Ältere Cookies enthalten nur den Namen (Zeit vor den Benutzerkonten) – siehe hooks.server.ts.
 */
export interface Session {
	pid?: number;
	v?: number;
	name?: string;
	iat: number;
}

function sign(payload: string) {
	return crypto.createHmac('sha256', config.sessionSecret).update(payload).digest('base64url');
}

export function createSessionToken(pid: number, v: number) {
	const payload = Buffer.from(JSON.stringify({ pid, v, iat: Date.now() } satisfies Session)).toString('base64url');
	return `${payload}.${sign(payload)}`;
}

export function readSessionToken(token: string | undefined): Session | null {
	if (!token) return null;
	const [payload, sig] = token.split('.');
	if (!payload || !sig) return null;
	const expected = sign(payload);
	if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
	try {
		const s = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Session;
		if (typeof s.iat !== 'number') return null;
		if (typeof s.pid !== 'number' && typeof s.name !== 'string') return null;
		if (Date.now() - s.iat > config.sessionDays * 86400_000) return null;
		return s;
	} catch {
		return null;
	}
}

/**
 * Ziel nach der Anmeldung: nur Pfade auf dieser Seite. Browser lesen „/\“ wie „//“ (fremde Adresse),
 * Steuerzeichen werden beim Auswerten entfernt – beides führt sonst zu Fehler 500 beim Weiterleiten.
 */
export function safeNext(next: string | null | undefined) {
	if (!next || !next.startsWith('/') || next.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(next)) return '/';
	return next;
}

/** Beliebige Daten signiert in ein Cookie packen (z. B. Zwischenstand der PocketID-Anmeldung). */
export function signData(data: unknown) {
	const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
	return `${payload}.${sign(payload)}`;
}

export function readSignedData<T>(token: string | undefined): T | null {
	if (!token) return null;
	const [payload, sig] = token.split('.');
	if (!payload || !sig) return null;
	const expected = sign(payload);
	if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
	try {
		return JSON.parse(Buffer.from(payload, 'base64url').toString()) as T;
	} catch {
		return null;
	}
}

export function sessionCookieOptions(secure: boolean) {
	return { path: '/', httpOnly: true, sameSite: 'lax' as const, secure, maxAge: config.sessionDays * 86400 };
}

/** Gemeinsames Passwort im Klartext (aus der Umgebung); als Hash aus der Verwaltung prüft authenticate(). */
export function checkPassword(input: string) {
	const shared = config.appPassword;
	if (!shared || shared.startsWith('scrypt$')) return false;
	const a = crypto.createHash('sha256').update(input).digest();
	const b = crypto.createHash('sha256').update(shared).digest();
	return crypto.timingSafeEqual(a, b);
}

/** Adresse für die Rate-Limits. Ohne Proxy-Header (z. B. direkter Zugriff auf den Container) gilt ein gemeinsames Limit. */
export function clientIp(getClientAddress: () => string) {
	try {
		return getClientAddress();
	} catch {
		return 'unbekannt';
	}
}

/** Einfaches Rate-Limit (im Speicher): max. Fehlversuche je Schlüssel (z. B. IP) in 15 Minuten. */
export function rateLimiter(max: number) {
	const attempts = new Map<string, { count: number; until: number }>();
	return {
		allowed(key: string) {
			const a = attempts.get(key);
			return !a || a.until < Date.now() || a.count < max;
		},
		fail(key: string) {
			const now = Date.now();
			const a = attempts.get(key);
			if (!a || a.until < now) {
				// abgelaufene Einträge gelegentlich wegräumen, damit die Liste nicht wächst
				if (attempts.size > 10_000) for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
				// Feste Obergrenze: Wer mit sehr vielen Adressen kommt, soll nicht den Speicher füllen
				if (attempts.size > 50_000) attempts.delete(attempts.keys().next().value!);
				attempts.set(key, { count: 1, until: now + 15 * 60_000 });
			} else a.count++;
		},
		reset(key: string) {
			attempts.delete(key);
		}
	};
}

/**
 * Login: 5 Fehlversuche je IP und Name, zusätzlich höchstens 30 je IP über alle Namen.
 * So sperrt ein Tippfehler nur diesen Namen – auch wenn hinter einem Proxy alle dieselbe IP haben –,
 * und wer viele Namen durchprobiert, wird trotzdem gebremst.
 */
const loginsPerName = rateLimiter(5);
const loginsPerIp = rateLimiter(30);
const loginKey = (ip: string, name: string) => `${ip}\n${name.trim().replace(/\s+/g, ' ').toLowerCase()}`;

export function loginAllowed(ip: string, name: string) {
	return loginsPerIp.allowed(ip) && loginsPerName.allowed(loginKey(ip, name));
}
export function registerFailedLogin(ip: string, name: string) {
	loginsPerIp.fail(ip);
	loginsPerName.fail(loginKey(ip, name));
}
/** Erfolgreich angemeldet: Zähler für diesen Namen zurücksetzen (die IP-Obergrenze bleibt). */
export function registerLogin(ip: string, name: string) {
	loginsPerName.reset(loginKey(ip, name));
}

/**
 * Hinweis für die Verwaltung: Anfragen kommen mit Proxy-Header an, ADDRESS_HEADER ist aber nicht gesetzt.
 * Dann sieht die App nur die Adresse des Proxys, und alle teilen sich die IP-Obergrenze beim Login.
 */
let proxyHeaderSeen = false;
export function noteProxyHeaders(headers: Headers) {
	if (!proxyHeaderSeen && !process.env.ADDRESS_HEADER && (headers.has('x-forwarded-for') || headers.has('forwarded'))) {
		proxyHeaderSeen = true;
	}
}
export const proxyWithoutAddressHeader = () => proxyHeaderSeen && !process.env.ADDRESS_HEADER;

/** Eigenes Limit für Einladungs-/Reset-Codes, damit alte Links nicht den Login der Familie sperren. */
export const codeLimiter = rateLimiter(20);
