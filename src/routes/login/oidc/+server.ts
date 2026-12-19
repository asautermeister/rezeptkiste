import { error, redirect } from '@sveltejs/kit';
import { oidcLabel, startLogin } from '#lib/server/oidc.ts';
import type { RequestHandler } from './$types';

/**
 * Weiterleitung zum Anmelde-Anbieter (PocketID).
 * ?verknuepfen=1 (angemeldet): das eigene Konto mit dem Anbieter-Konto verknüpfen.
 * Absichtlich GET statt Formular: die CSP (form-action 'self') würde die Weiterleitung nach einem POST sperren.
 */
export const GET: RequestHandler = async ({ url, cookies, locals }) => {
	if (!oidcLabel()) error(404);
	const next = url.searchParams.get('next');
	const link = url.searchParams.get('verknuepfen') === '1' && locals.user ? locals.user.id : null;
	let target: string;
	try {
		target = await startLogin(cookies, url, {
			next: next && next.startsWith('/') && !next.startsWith('//') ? next : '/',
			link
		});
	} catch (err) {
		console.error('PocketID-Anmeldung konnte nicht starten:', err);
		redirect(303, link ? '/profil?pocketid=fehler#pocketid' : '/login?fehler=pocketid');
	}
	// redirect() erlaubt keine fremden Adressen – daher die Weiterleitung von Hand
	return new Response(null, { status: 303, headers: { Location: target, 'Cache-Control': 'no-store' } });
};
