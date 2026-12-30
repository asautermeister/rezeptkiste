import { msg } from '#lib/i18n/messages.ts';
import { fail, redirect } from '@sveltejs/kit';
import { findOpenInvite, MIN_PASSWORD, passwordProblem, redeemInvite } from '#lib/server/accounts.ts';
import { clientIp, codeLimiter, createSessionToken, SESSION_COOKIE, sessionCookieOptions } from '#lib/server/session.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, getClientAddress, locals }) => {
	if (!codeLimiter.allowed(clientIp(getClientAddress))) return { state: 'limit' as const };
	const invite = findOpenInvite(params.code);
	if (!invite) return { state: 'invalid' as const, loggedIn: !!locals.user };
	return {
		state: 'ok' as const,
		kind: invite.kind,
		// fester Name bei Reset oder an bestehenden Namen geknüpfter Einladung, sonst nur Vorschlag
		fixedName: invite.person_name,
		suggestedName: invite.name,
		invitedBy: invite.created_by,
		minPassword: MIN_PASSWORD,
		loggedInAs: locals.user?.name ?? null
	};
};

export const actions: Actions = {
	default: async ({ params, request, cookies, url, getClientAddress, locals }) => {
		const ip = clientIp(getClientAddress);
		if (!codeLimiter.allowed(ip)) return fail(429, { name: '', error: msg(locals.uiLang, 'Zu viele Versuche. Bitte in 15 Minuten erneut probieren.') });
		const form = await request.formData();
		const name = String(form.get('name') ?? '');
		const pw = String(form.get('password') ?? '');
		const problem = passwordProblem(pw, String(form.get('confirm') ?? ''));
		if (problem) return fail(400, { name, error: msg(locals.uiLang, problem) });
		const { account, error } = await redeemInvite(params.code, name, pw);
		if (!account) {
			codeLimiter.fail(ip);
			return fail(400, { name, error: msg(locals.uiLang, error) });
		}
		cookies.set(SESSION_COOKIE, createSessionToken(account.id, account.session_version), sessionCookieOptions(url.protocol === 'https:'));
		redirect(303, '/?willkommen=1');
	}
};
