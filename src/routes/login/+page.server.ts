import { msg } from '#lib/i18n/messages.ts';
import { translator, type UiLang } from '#lib/i18n/index.ts';
import { fail, redirect } from '@sveltejs/kit';
import { authenticate, sharedLoginEnabled } from '#lib/server/accounts.ts';
import { oidcLabel, oidcOnly } from '#lib/server/oidc.ts';
import {
	clientIp,
	checkPassword,
	createSessionToken,
	loginAllowed,
	registerFailedLogin,
	registerLogin,
	safeNext,
	SESSION_COOKIE,
	sessionCookieOptions
} from '#lib/server/session.ts';
import type { Actions, PageServerLoad } from './$types';


export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) redirect(303, safeNext(url.searchParams.get('next')));
	const fehler = url.searchParams.get('fehler');
	const only = oidcOnly();
	// Nur über den Anbieter: Anmeldeseite überspringen – außer nach einem Fehler oder dem Abmelden
	if (only && !fehler && !url.searchParams.has('abgemeldet')) {
		redirect(303, `/login/oidc?next=${encodeURIComponent(safeNext(url.searchParams.get('next')))}`);
	}
	return {
		only,
		loggedOut: url.searchParams.has('abgemeldet'),
		shared: sharedLoginEnabled(),
		oidc: oidcLabel(),
		next: safeNext(url.searchParams.get('next')),
		oidcError: oidcMessage(locals.uiLang, fehler, only)
	};
};

export const actions: Actions = {
	default: async ({ request, cookies, getClientAddress, url, locals }) => {
		if (oidcOnly()) return fail(403, { name: '', error: translator(locals.uiLang)('login.onlyVia', oidcLabel() ?? 'PocketID') });
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim().slice(0, 40);
		const password = String(form.get('password') ?? '');
		const ip = clientIp(getClientAddress);

		if (!loginAllowed(ip, name)) return fail(429, { name, error: msg(locals.uiLang, 'Zu viele Versuche. Bitte in 15 Minuten erneut probieren.') });
		if (!name) return fail(400, { name, error: msg(locals.uiLang, 'Bitte gib deinen Namen ein.') });
		const { account, error } = await authenticate(name, password, checkPassword);
		if (!account) {
			registerFailedLogin(ip, name);
			return fail(401, { name, error: msg(locals.uiLang, error) });
		}
		registerLogin(ip, name);
		cookies.set(SESSION_COOKIE, createSessionToken(account.id, account.session_version), sessionCookieOptions(url.protocol === 'https:'));
		redirect(303, safeNext(url.searchParams.get('next')));
	}
};

function oidcMessage(lang: UiLang, fehler: string | null, only: boolean) {
	const t = translator(lang);
	const p = oidcLabel();
	if (fehler === 'gesperrt') return msg(lang, 'Dieser Zugang ist gesperrt.');
	if (fehler === 'pocketid') return t('login.oidcFailed', p);
	if (fehler === 'unbekannt') return only ? t('login.oidcUnknownOnly', p) : t('login.oidcUnknown', p);
	return null;
}
