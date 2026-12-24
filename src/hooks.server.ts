import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { findAccount, getAccount, hasOwnLogin, sharedLoginEnabled, touchLastSeen, type Account } from '#lib/server/accounts.ts';
import { createSessionToken, noteProxyHeaders, readSessionToken, SESSION_COOKIE, sessionCookieOptions } from '#lib/server/session.ts';
import { startWorker } from '#lib/server/jobs.ts';
import { startNightly } from '#lib/server/nightly.ts';
import { secretFile, secretSource } from '#lib/server/secret.ts';
import { DEFAULT_THEME, isColorMode, isTheme } from '#lib/themes.ts';
import { oidcOnly } from '#lib/server/oidc.ts';
import { isPublicPath, publicEnabled } from '#lib/server/public.ts';
import { safeMode } from '#lib/server/settings.ts';
import { config } from '#lib/server/config.ts';
import { featureOfPath } from '#lib/features.ts';
import { handleApi } from '#lib/server/api.ts';
import { featureEnabled } from '#lib/server/features.ts';
import { needsSetup, setupCode } from '#lib/server/setup.ts';
import { isUiLang } from '#lib/i18n/index.ts';

export const init: ServerInit = () => {
	// Früh prüfen: Ohne Geheimnis und ohne beschreibbaren Datenordner soll schon der Start scheitern
	const secret = secretSource();
	startWorker();
	startNightly();
	if (secret === 'neu') {
		console.log(`SESSION_SECRET ist nicht gesetzt – neuer Zufallswert in ${secretFile()} abgelegt.`);
		if (!needsSetup()) {
			console.warn('Achtung: Diese Installation gab es schon. War SESSION_SECRET früher gesetzt, bitte wieder eintragen – sonst sind alle abgemeldet und gespeicherte API-Keys nicht lesbar.');
		}
	}
	if (!process.env.ORIGIN) {
		console.warn('ORIGIN ist nicht gesetzt. Ohne HTTPS davor klappt dann kein Absenden – bitte auf die Adresse im Browser setzen, z. B. ORIGIN=http://localhost:3000');
	}
	if (process.env.OIDC_ONLY && !oidcOnly()) console.warn('OIDC_ONLY ist gesetzt, aber PocketID ist nicht eingerichtet (oder in der Verwaltung ausgeschaltet).');
	if (safeMode()) console.warn('SETTINGS_SAFE_MODE: Einstellungen aus der Verwaltung werden ignoriert, es gelten nur die Umgebungsvariablen.');
	if (needsSetup()) {
		const origin = process.env.ORIGIN?.replace(/\/+$/, '') ?? '';
		console.log(`Neue Installation – Einrichtung unter ${origin}/einrichtung mit dem Code: ${setupCode()}`);
	}
	if (oidcOnly()) console.log('Anmeldung nur über OpenID Connect (OIDC_ONLY)');
	if (publicEnabled()) console.log('Öffentliche Rezeptseite unter /oeffentlich (PUBLIC_RECIPES)');
};

const PUBLIC_PATHS = ['/adresse', '/login', '/login/oidc', '/login/oidc/callback', '/manifest.webmanifest', '/favicon.svg', '/robots.txt', '/icon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png'];

// „zuletzt gesehen“ höchstens alle 10 Minuten schreiben
const lastTouch = new Map<number, number>();

export const handle: Handle = async ({ event, resolve }) => {
	noteProxyHeaders(event.request.headers);
	// Wie SvelteKit bei der Routenwahl dekodieren – sonst kommt z. B. /%76erwaltung an den Prüfungen unten vorbei
	let path: string;
	try {
		path = event.url.pathname.split('%25').map(decodeURI).join('%25');
	} catch {
		return new Response('Ungültige Adresse', { status: 400 });
	}
	// Schnittstelle: eigener Zugang per Token. Cookies zählen dort nicht, und es gibt keine Umleitung zur Anmeldung
	if (path === '/api' || path.startsWith('/api/')) {
		event.locals.user = null;
		event.locals.uiLang = config.uiLanguage;
		return handleApi(event, () => resolve(event));
	}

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
	// Nur über den Anbieter: Sitzungen von Konten ohne Verknüpfung (z. B. alte Passwort-Sitzungen) zählen nicht
	if (account && oidcOnly() && !account.oidc_sub) account = undefined;

	event.locals.user = account
		? {
				id: account.id,
				name: account.name,
				role: account.role,
				hasPassword: !!account.password_hash,
				ownLogin: hasOwnLogin(account),
				theme: isTheme(account.theme) ? account.theme : DEFAULT_THEME,
				colorMode: isColorMode(account.color_mode) ? account.color_mode : 'auto',
				// Eine gewählte Sprache, die nicht mehr eingestellt ist, zählt nicht – dann gilt der Standard
				lang: account.lang && config.recipeLanguages.includes(account.lang as never) ? account.lang : config.recipeLanguages[0],
				langChoice: account.lang && config.recipeLanguages.includes(account.lang as never) ? account.lang : null,
				uiLangChoice: isUiLang(account.ui_lang) ? account.ui_lang : null
			}
		: null;
	event.locals.uiLang = event.locals.user?.uiLangChoice ?? config.uiLanguage;
	if (account && Date.now() - (lastTouch.get(account.id) ?? 0) > 600_000) {
		lastTouch.set(account.id, Date.now());
		touchLastSeen(account.id);
	}

	// Frische Installation: alles führt zur Einrichtung des ersten Admins – auch die Anmeldung,
	// sonst ließe sich über das gemeinsame Passwort oder PocketID vorher ein Konto anlegen.
	const setup = needsSetup();
	if (setup && !(path === '/einrichtung' || path.startsWith('/_app/') || (PUBLIC_PATHS.includes(path) && !path.startsWith('/login')))) {
		redirect(303, '/einrichtung');
	}
	// Einladungen und Reset-Links setzen Passwörter – bei OIDC_ONLY gibt es keine
	if (oidcOnly() && (path === '/einladen' || path.startsWith('/einladung/'))) redirect(303, '/');
	const isPublic = (setup && path === '/einrichtung') || PUBLIC_PATHS.includes(path) || path.startsWith('/_app/') || path.startsWith('/einladung/') || isPublicPath(path);
	if (!event.locals.user && !isPublic) {
		if (session) event.cookies.delete(SESSION_COOKIE, { path: '/' });
		redirect(303, `/login?next=${encodeURIComponent(event.url.pathname + event.url.search)}`);
	}
	if (path.startsWith('/verwaltung') && event.locals.user?.role !== 'admin') {
		redirect(303, '/');
	}
	// Ausgeschaltete Funktionen (Verwaltung → Funktionen): Aktionen und andere Schreibzugriffe
	// hier abweisen; Seiten und GET-Endpunkte melden 404 selbst (requireFeature), damit die normale Fehlerseite kommt
	const feature = featureOfPath(path);
	if (feature && event.request.method !== 'GET' && event.request.method !== 'HEAD' && !featureEnabled(feature)) {
		return new Response('Nicht gefunden', { status: 404 });
	}

	// Darstellung schon im ausgelieferten HTML setzen – kein Aufblitzen, kein Inline-Skript (CSP)
	const user = event.locals.user;
	const lang = event.locals.uiLang;
	const response = await resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace(
				'<html lang="de">',
				user ? `<html lang="${lang}" data-theme="${user.theme}" data-mode="${user.colorMode}">` : `<html lang="${lang}">`
			)
	});
	response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	// same-origin: fremde Seiten sehen keine Adressen (auch keine Einladungscodes). Nicht „no-referrer“ –
	// dann schickt der Browser beim Absenden Origin: null und der CSRF-Schutz lehnt ab.
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('X-Frame-Options', 'DENY');
	return response;
};
