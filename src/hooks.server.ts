import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { findAccount, getAccount, hasOwnLogin, sharedLoginEnabled, touchLastSeen, type Account } from '#lib/server/accounts.ts';
import { createSessionToken, readSessionToken, SESSION_COOKIE, sessionCookieOptions } from '#lib/server/session.ts';
import { startWorker } from '#lib/server/jobs.ts';

export const init: ServerInit = () => {
	startWorker();
};

const PUBLIC_PATHS = ['/login', '/login/oidc', '/login/oidc/callback', '/manifest.webmanifest', '/favicon.svg', '/robots.txt', '/icon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png'];

// „zuletzt gesehen“ höchstens alle 10 Minuten schreiben
const lastTouch = new Map<number, number>();

export const handle: Handle = async ({ event, resolve }) => {
	const session = readSessionToken(event.cookies.get(SESSION_COOKIE));
	let account: Account | undefined;
	if (session?.pid) {
		account = getAccount(session.pid);
		if (account && (account.disabled || account.session_version !== session.v)) account = undefined;
	} else if (session?.name) {
		// Cookie aus der Zeit vor den Benutzerkonten: nur gültig, solange das gemeinsame Passwort erlaubt ist
		// und der Name kein eigenes Passwort hat. Dann auf das neue Format umstellen.
		const a = findAccount(session.name);
		if (a && !hasOwnLogin(a) && !a.disabled && sharedLoginEnabled()) {
			account = a;
			event.cookies.set(SESSION_COOKIE, createSessionToken(a.id, a.session_version), sessionCookieOptions(event.url.protocol === 'https:'));
		}
	}
	// Ohne eigenen Zugang (Passwort oder PocketID) zählt die Sitzung nur, solange das gemeinsame Passwort erlaubt ist
	if (account && !hasOwnLogin(account) && !sharedLoginEnabled()) account = undefined;

	event.locals.user = account
		? { id: account.id, name: account.name, role: account.role, ownLogin: hasOwnLogin(account) }
		: null;
	if (account && Date.now() - (lastTouch.get(account.id) ?? 0) > 600_000) {
		lastTouch.set(account.id, Date.now());
		touchLastSeen(account.id);
	}

	const path = event.url.pathname;
	const isPublic = PUBLIC_PATHS.includes(path) || path.startsWith('/_app/') || path.startsWith('/einladung/');
	if (!event.locals.user && !isPublic) {
		if (session) event.cookies.delete(SESSION_COOKIE, { path: '/' });
		redirect(303, `/login?next=${encodeURIComponent(path + event.url.search)}`);
	}
	if (path.startsWith('/verwaltung') && event.locals.user?.role !== 'admin') {
		redirect(303, '/');
	}

	const response = await resolve(event);
	response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	// same-origin: fremde Seiten sehen keine Adressen (auch keine Einladungscodes). Nicht „no-referrer“ –
	// dann schickt der Browser beim Absenden Origin: null und der CSRF-Schutz lehnt ab.
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('X-Frame-Options', 'DENY');
	return response;
};
