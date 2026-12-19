import { redirect } from '@sveltejs/kit';
import { createOidcAccount, findAccountByOidc, getAccount, linkOidc } from '#lib/server/accounts.ts';
import { finishLogin, OidcError } from '#lib/server/oidc.ts';
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

/** Rückkehr vom Anmelde-Anbieter: anmelden (Konto bei Bedarf anlegen) oder verknüpfen. */
export const GET: RequestHandler = async ({ url, cookies, locals }) => {
	let result;
	try {
		result = await finishLogin(cookies, url);
	} catch (err) {
		console.error('PocketID-Anmeldung fehlgeschlagen:', err instanceof OidcError ? err.message : err);
		redirect(303, locals.user ? '/profil?pocketid=fehler#pocketid' : '/login?fehler=pocketid');
	}
	const { identity, flow } = result;

	// Verknüpfen: nur für das Konto, das die Verknüpfung gestartet hat und noch angemeldet ist
	if (flow.link) {
		if (locals.user?.id !== flow.link) redirect(303, '/login?fehler=pocketid');
		const problem = linkOidc(flow.link, identity.sub);
		if (problem) {
			console.warn(`PocketID-Verknüpfung für ${locals.user.name} abgelehnt: ${problem}`);
			redirect(303, '/profil?pocketid=vergeben#pocketid');
		}
		redirect(303, '/profil?pocketid=ok#pocketid');
	}

	let account = findAccountByOidc(identity.sub);
	const isNew = !account;
	account ??= createOidcAccount(identity.sub, identity.name);
	if (account.disabled) redirect(303, '/login?fehler=gesperrt');
	if (isNew) console.log(`PocketID: neues Konto „${account.name}“ angelegt`);

	account = getAccount(account.id)!;
	cookies.set(SESSION_COOKIE, createSessionToken(account.id, account.session_version), sessionCookieOptions(url.protocol === 'https:'));
	redirect(303, isNew ? '/?willkommen=1' : flow.next);
};
