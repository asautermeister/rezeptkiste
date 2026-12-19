import { fail } from '@sveltejs/kit';
import {
	bumpSessions,
	getAccount,
	hasOwnLogin,
	MIN_PASSWORD,
	passwordProblem,
	renameAccount,
	setPassword,
	unlinkOidc,
	verifyPassword,
	type Account
} from '#lib/server/accounts.ts';
import { oidcLabel } from '#lib/server/oidc.ts';
import { db } from '#lib/server/db.ts';
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from '#lib/server/session.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const me = getAccount(locals.user!.id)!;
	const { n } = db().prepare('SELECT COUNT(*) AS n FROM recipes WHERE created_by_id = ?').get(me.id) as { n: number };
	const status = url.searchParams.get('pocketid');
	return {
		name: me.name,
		role: me.role,
		hasPassword: !!me.password_hash,
		ownLogin: hasOwnLogin(me),
		oidc: oidcLabel(),
		oidcLinked: !!me.oidc_sub,
		oidcStatus: status === 'ok' || status === 'vergeben' || status === 'fehler' ? status : null,
		created: me.created_at,
		recipeCount: n,
		minPassword: MIN_PASSWORD
	};
};

export const actions: Actions = {
	name: async ({ request, locals }) => {
		const name = String((await request.formData()).get('name') ?? '');
		const error = renameAccount(locals.user!.id, name);
		if (error) return fail(400, { nameError: error });
		return { nameOk: true };
	},
	password: async ({ request, locals, cookies, url }) => {
		const form = await request.formData();
		const me = getAccount(locals.user!.id)!;
		if (me.password_hash) {
			const ok = await verifyPassword(String(form.get('current') ?? ''), me.password_hash);
			if (!ok) return fail(400, { pwError: 'Das bisherige Passwort stimmt nicht.' });
		}
		const problem = passwordProblem(String(form.get('password') ?? ''), String(form.get('confirm') ?? ''));
		if (problem) return fail(400, { pwError: problem });
		const updated = await setPassword(me.id, String(form.get('password')));
		keepThisDevice(updated, cookies, url);
		return { pwOk: true, nowAdmin: updated.role === 'admin' && me.role !== 'admin' };
	},
	unlinkOidc: ({ locals }) => {
		const problem = unlinkOidc(locals.user!.id);
		if (problem) return fail(400, { oidcError: problem });
		return { oidcUnlinked: true };
	},
	others: ({ locals, cookies, url }) => {
		keepThisDevice(bumpSessions(locals.user!.id), cookies, url);
		return { othersOk: true };
	}
};

/** Nach dem Hochzählen der Sitzungs-Version bleibt nur dieses Gerät angemeldet. */
function keepThisDevice(a: Account, cookies: import('@sveltejs/kit').Cookies, url: URL) {
	cookies.set(SESSION_COOKIE, createSessionToken(a.id, a.session_version), sessionCookieOptions(url.protocol === 'https:'));
}
