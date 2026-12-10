import { fail } from '@sveltejs/kit';
import { createInvite, findAccount, INVITE_DAYS, inviteStatus, listAccounts, listInvites, revokeInvite } from '#lib/server/accounts.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const me = locals.user!;
	return {
		days: INVITE_DAYS,
		// Namen aus der Zeit mit gemeinsamem Passwort, die noch kein Konto haben
		legacyNames: listAccounts()
			.filter((a) => !a.has_password && !a.disabled)
			.map((a) => a.name),
		invites: listInvites({ createdBy: me.id })
			.filter((i) => i.kind === 'invite')
			.map((i) => ({ ...i, status: inviteStatus(i) }))
	};
};

export const actions: Actions = {
	create: async ({ request, locals, url }) => {
		const me = locals.user!;
		const name = String((await request.formData()).get('name') ?? '').trim().slice(0, 40);
		let personId: number | null = null;
		if (name) {
			const existing = findAccount(name);
			if (existing?.password_hash) return fail(400, { name, error: `${existing.name} hat schon ein Konto.` });
			if (existing?.disabled) return fail(400, { name, error: `${existing.name} ist gesperrt.` });
			// alter Name ohne Konto: Einladung daran knüpfen, damit „Erfasst von“ erhalten bleibt
			personId = existing?.id ?? null;
		}
		const { code } = createInvite({ kind: 'invite', createdBy: me.id, name: name || null, personId });
		return {
			created: { code, url: `${url.origin}/einladung/${code}`, name: name || null, linked: personId !== null }
		};
	},
	revoke: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		revokeInvite(id, locals.user!);
	}
};
