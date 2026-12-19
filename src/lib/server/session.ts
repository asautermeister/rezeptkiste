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

export function checkPassword(input: string) {
	const a = crypto.createHash('sha256').update(input).digest();
	const b = crypto.createHash('sha256').update(config.appPassword).digest();
	return crypto.timingSafeEqual(a, b);
}

/** Einfaches Rate-Limit (pro IP, im Speicher): max. Fehlversuche je 15 Minuten. */
export function rateLimiter(max: number) {
	const attempts = new Map<string, { count: number; until: number }>();
	return {
		allowed(ip: string) {
			const a = attempts.get(ip);
			return !a || a.until < Date.now() || a.count < max;
		},
		fail(ip: string) {
			const a = attempts.get(ip);
			if (!a || a.until < Date.now()) attempts.set(ip, { count: 1, until: Date.now() + 15 * 60_000 });
			else a.count++;
		}
	};
}

const logins = rateLimiter(5);
export const loginAllowed = logins.allowed;
export const registerFailedLogin = logins.fail;

/** Eigenes Limit für Einladungs-/Reset-Codes, damit alte Links nicht den Login der Familie sperren. */
export const codeLimiter = rateLimiter(20);
