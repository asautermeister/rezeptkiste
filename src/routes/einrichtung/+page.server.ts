import { msg } from '#lib/i18n/messages.ts';
import { fail, redirect } from '@sveltejs/kit';
import { MIN_PASSWORD, passwordProblem } from '#lib/server/accounts.ts';
import { oidcOnly } from '#lib/server/oidc.ts';
import { clientIp, codeLimiter, createSessionToken, SESSION_COOKIE, sessionCookieOptions } from '#lib/server/session.ts';
import { checkSetupCode, createFirstAdmin, needsSetup } from '#lib/server/setup.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	if (!needsSetup()) redirect(303, '/');
	// Admin mit Passwort würde bei OIDC_ONLY sofort wieder abgemeldet
	return { minPassword: MIN_PASSWORD, blocked: oidcOnly() };
};

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress, locals }) => {
		if (!needsSetup()) redirect(303, '/');
		if (oidcOnly()) return fail(400, { name: '', error: msg(locals.uiLang, 'OIDC_ONLY ist gesetzt – für die Einrichtung vorübergehend entfernen.') });
		const ip = clientIp(getClientAddress);
		if (!codeLimiter.allowed(ip)) return fail(429, { name: '', error: msg(locals.uiLang, 'Zu viele Versuche. Bitte in 15 Minuten erneut probieren.') });
		const form = await request.formData();
		const name = String(form.get('name') ?? '');
		if (!checkSetupCode(String(form.get('code') ?? ''))) {
			codeLimiter.fail(ip);
			return fail(400, { name, error: msg(locals.uiLang, 'Der Einrichtungs-Code stimmt nicht. Er steht im Log des Containers.') });
		}
		const pw = String(form.get('password') ?? '');
		const problem = passwordProblem(pw, String(form.get('confirm') ?? ''));
		if (problem) return fail(400, { name, error: msg(locals.uiLang, problem) });
		const { account, error } = await createFirstAdmin(name, pw);
		if (!account) return fail(400, { name, error: msg(locals.uiLang, error) });
		cookies.set(SESSION_COOKIE, createSessionToken(account.id, account.session_version), sessionCookieOptions(url.protocol === 'https:'));
		redirect(303, '/verwaltung/einstellungen?einrichtung=1');
	}
};
