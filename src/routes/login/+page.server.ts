import { fail, redirect } from '@sveltejs/kit';
import { authenticate, sharedLoginEnabled } from '#lib/server/accounts.ts';
import { oidcLabel } from '#lib/server/oidc.ts';
import {
	checkPassword,
	createSessionToken,
	loginAllowed,
	registerFailedLogin,
	SESSION_COOKIE,
	sessionCookieOptions
} from '#lib/server/session.ts';
import type { Actions, PageServerLoad } from './$types';

function safeNext(next: string | null) {
	return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) redirect(303, safeNext(url.searchParams.get('next')));
	const fehler = url.searchParams.get('fehler');
	return {
		shared: sharedLoginEnabled(),
		oidc: oidcLabel(),
		next: safeNext(url.searchParams.get('next')),
		oidcError:
			fehler === 'gesperrt'
				? 'Dieser Zugang ist gesperrt.'
				: fehler === 'pocketid'
					? `Die Anmeldung über ${oidcLabel() ?? 'den Anbieter'} hat nicht geklappt. Bitte noch einmal versuchen.`
					: null
	};
};

export const actions: Actions = {
	default: async ({ request, cookies, getClientAddress, url }) => {
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim().slice(0, 40);
		const password = String(form.get('password') ?? '');
		let ip = 'unbekannt';
		try {
			ip = getClientAddress();
		} catch {
			// ohne Proxy-Header (z. B. direkter Zugriff auf den Container) – gemeinsames Limit
		}

		if (!loginAllowed(ip)) return fail(429, { name, error: 'Zu viele Versuche. Bitte in 15 Minuten erneut probieren.' });
		if (!name) return fail(400, { name, error: 'Bitte gib deinen Namen ein.' });
		const { account, error } = await authenticate(name, password, checkPassword);
		if (!account) {
			registerFailedLogin(ip);
			return fail(401, { name, error });
		}
		cookies.set(SESSION_COOKIE, createSessionToken(account.id, account.session_version), sessionCookieOptions(url.protocol === 'https:'));
		redirect(303, safeNext(url.searchParams.get('next')));
	}
};
