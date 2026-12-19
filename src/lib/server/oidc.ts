import crypto from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { config } from './config.ts';
import { readSignedData, signData } from './session.ts';

/**
 * Anmeldung über OpenID Connect (getestet mit PocketID): Authorization Code Flow mit PKCE.
 * Das ID-Token kommt direkt vom Token-Endpunkt über TLS; seine Herkunft ist damit gesichert
 * (OpenID Connect Core 3.1.3.7), geprüft werden Aussteller, Empfänger, Ablauf und Nonce.
 */

export const OIDC_COOKIE = 'rk_oidc';
const FLOW_MINUTES = 10;

interface Discovery {
	issuer: string;
	authorization_endpoint: string;
	token_endpoint: string;
	userinfo_endpoint?: string;
}

/** Zwischenstand zwischen Weiterleitung zum Anbieter und Rückkehr */
interface Flow {
	state: string;
	nonce: string;
	verifier: string;
	next: string;
	/** gesetzt, wenn ein angemeldetes Konto mit dem Anbieter verknüpft werden soll */
	link: number | null;
	iat: number;
}

export interface OidcIdentity {
	sub: string;
	name: string | null;
	email: string | null;
}

export class OidcError extends Error {}

export function oidcLabel() {
	return config.oidc?.label ?? null;
}

let discovery: Promise<Discovery> | undefined;

function discover(): Promise<Discovery> {
	const oidc = config.oidc;
	if (!oidc) return Promise.reject(new OidcError('OpenID Connect ist nicht eingerichtet.'));
	discovery ??= (async () => {
		const res = await fetch(`${oidc.issuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(10_000) });
		if (!res.ok) throw new OidcError(`Anbieter-Konfiguration nicht abrufbar (HTTP ${res.status}).`);
		const d = (await res.json()) as Discovery;
		if (d.issuer?.replace(/\/+$/, '') !== oidc.issuer) throw new OidcError(`Aussteller passt nicht: ${d.issuer}`);
		if (!d.authorization_endpoint || !d.token_endpoint) throw new OidcError('Anbieter-Konfiguration unvollständig.');
		return d;
	})();
	// Fehler nicht zwischenspeichern – beim nächsten Versuch neu abrufen
	discovery.catch(() => (discovery = undefined));
	return discovery;
}

const random = () => crypto.randomBytes(32).toString('base64url');

function cookieOptions(url: URL) {
	return { path: '/login/oidc', httpOnly: true, sameSite: 'lax' as const, secure: url.protocol === 'https:', maxAge: FLOW_MINUTES * 60 };
}

export function redirectUri(url: URL) {
	return `${url.origin}/login/oidc/callback`;
}

/** Startet die Anmeldung: merkt sich state/nonce/PKCE im Cookie und liefert die Adresse beim Anbieter. */
export async function startLogin(cookies: Cookies, url: URL, opts: { next: string; link: number | null }) {
	const d = await discover();
	const oidc = config.oidc!;
	const flow: Flow = { state: random(), nonce: random(), verifier: random(), next: opts.next, link: opts.link, iat: Date.now() };
	cookies.set(OIDC_COOKIE, signData(flow), cookieOptions(url));
	const auth = new URL(d.authorization_endpoint);
	auth.searchParams.set('response_type', 'code');
	auth.searchParams.set('client_id', oidc.clientId);
	auth.searchParams.set('redirect_uri', redirectUri(url));
	auth.searchParams.set('scope', oidc.scopes);
	auth.searchParams.set('state', flow.state);
	auth.searchParams.set('nonce', flow.nonce);
	auth.searchParams.set('code_challenge', crypto.createHash('sha256').update(flow.verifier).digest('base64url'));
	auth.searchParams.set('code_challenge_method', 'S256');
	return auth.href;
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
	const part = jwt.split('.')[1];
	if (!part) throw new OidcError('ID-Token ist ungültig.');
	return JSON.parse(Buffer.from(part, 'base64url').toString()) as Record<string, unknown>;
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Rückkehr vom Anbieter: Code einlösen, Token prüfen, Identität liefern. */
export async function finishLogin(cookies: Cookies, url: URL): Promise<{ identity: OidcIdentity; flow: Flow }> {
	const flow = readSignedData<Flow>(cookies.get(OIDC_COOKIE));
	cookies.delete(OIDC_COOKIE, { path: '/login/oidc' });
	if (!flow || Date.now() - flow.iat > FLOW_MINUTES * 60_000) throw new OidcError('Anmeldung abgelaufen – bitte noch einmal versuchen.');

	const p = url.searchParams;
	if (p.get('error')) throw new OidcError(`Anbieter meldet: ${p.get('error_description') || p.get('error')}`);
	const state = p.get('state') ?? '';
	if (state.length !== flow.state.length || !crypto.timingSafeEqual(Buffer.from(state), Buffer.from(flow.state))) {
		throw new OidcError('Ungültiger Rücksprung (state).');
	}
	const code = p.get('code');
	if (!code) throw new OidcError('Kein Code vom Anbieter erhalten.');

	const d = await discover();
	const oidc = config.oidc!;
	const body = new URLSearchParams({
		grant_type: 'authorization_code',
		code,
		redirect_uri: redirectUri(url),
		code_verifier: flow.verifier
	});
	const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };
	if (oidc.clientSecret) {
		headers.Authorization = `Basic ${Buffer.from(`${encodeURIComponent(oidc.clientId)}:${encodeURIComponent(oidc.clientSecret)}`).toString('base64')}`;
	} else {
		body.set('client_id', oidc.clientId);
	}
	const res = await fetch(d.token_endpoint, { method: 'POST', headers, body, signal: AbortSignal.timeout(15_000) });
	const token = (await res.json().catch(() => ({}))) as { id_token?: string; access_token?: string; error?: string };
	if (!res.ok || !token.id_token) throw new OidcError(`Token-Abruf fehlgeschlagen (HTTP ${res.status}${token.error ? `, ${token.error}` : ''}).`);

	const claims = decodeJwtPayload(token.id_token);
	const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
	const now = Date.now() / 1000;
	if (str(claims.iss)?.replace(/\/+$/, '') !== d.issuer.replace(/\/+$/, '')) throw new OidcError('ID-Token: falscher Aussteller.');
	if (!aud.includes(oidc.clientId)) throw new OidcError('ID-Token: falscher Empfänger.');
	if (aud.length > 1 && claims.azp !== oidc.clientId) throw new OidcError('ID-Token: falscher Empfänger (azp).');
	if (typeof claims.exp !== 'number' || claims.exp < now - 60) throw new OidcError('ID-Token ist abgelaufen.');
	if (claims.nonce !== flow.nonce) throw new OidcError('ID-Token: Nonce passt nicht.');
	const sub = str(claims.sub);
	if (!sub) throw new OidcError('ID-Token ohne Kennung (sub).');

	// Name und E-Mail stehen nicht bei jedem Anbieter im ID-Token – dann vom Userinfo-Endpunkt
	let info: Record<string, unknown> = {};
	if (d.userinfo_endpoint && token.access_token && !(str(claims.name) || str(claims.preferred_username))) {
		const r = await fetch(d.userinfo_endpoint, {
			headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/json' },
			signal: AbortSignal.timeout(10_000)
		});
		if (r.ok) {
			const u = (await r.json().catch(() => ({}))) as Record<string, unknown>;
			if (u.sub === sub) info = u;
		}
	}
	const pick = (k: string) => str(claims[k]) ?? str(info[k]);
	const given = [pick('given_name'), pick('family_name')].filter(Boolean).join(' ') || null;
	return {
		identity: { sub, name: pick('name') ?? given ?? pick('preferred_username'), email: pick('email') },
		flow
	};
}
