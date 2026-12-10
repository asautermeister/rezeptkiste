import { error, fail } from '@sveltejs/kit';
import {
	createInvite,
	getAccount,
	INVITE_DAYS,
	inviteStatus,
	listAccounts,
	listInvites,
	RESET_DAYS,
	revokeInvite,
	setDisabled,
	setRole,
	setSetting,
	sharedLoginEnabled
} from '#lib/server/accounts.ts';
import { classifyRunning, enqueueClassify, lastClassifyError } from '#lib/server/jobs.ts';
import { countToClassify } from '#lib/server/recipes.ts';
import type { Actions, PageServerLoad } from './$types';

// Zugriff nur für Admins – zusätzlich in hooks.server.ts abgesichert
export const load: PageServerLoad = ({ locals }) => {
	if (locals.user?.role !== 'admin') error(403);
	return {
		me: locals.user.id,
		shared: sharedLoginEnabled(),
		accounts: listAccounts(),
		invites: listInvites().map((i) => ({ ...i, status: inviteStatus(i) })),
		toClassify: countToClassify(),
		classifying: classifyRunning(),
		classifyError: lastClassifyError()
	};
};

async function personFrom(request: Request) {
	const id = Number((await request.formData()).get('id'));
	const a = getAccount(id);
	if (!a) error(404, 'Person nicht gefunden');
	return a;
}

export const actions: Actions = {
	role: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		const a = await personFrom(request);
		const err = setRole(a.id, a.role === 'admin' ? 'member' : 'admin');
		if (err) return fail(400, { error: err });
	},
	disable: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		const a = await personFrom(request);
		if (a.id === locals.user.id) return fail(400, { error: 'Du kannst dich nicht selbst sperren.' });
		const err = setDisabled(a.id, !a.disabled);
		if (err) return fail(400, { error: err });
	},
	/** Mit Passwort: Reset-Code. Ohne (alter Name): Einladung, die an den Namen geknüpft ist. */
	code: async ({ request, locals, url }) => {
		if (locals.user?.role !== 'admin') error(403);
		const a = await personFrom(request);
		if (a.disabled) return fail(400, { error: `${a.name} ist gesperrt.` });
		const kind = a.password_hash ? 'reset' : 'invite';
		const { code } = createInvite({ kind, createdBy: locals.user.id, personId: a.id, name: a.name });
		return { created: { code, url: `${url.origin}/einladung/${code}`, name: a.name, kind, days: kind === 'reset' ? RESET_DAYS : INVITE_DAYS } };
	},
	revoke: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		revokeInvite(Number((await request.formData()).get('id')), locals.user);
	},
	classify: async ({ locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		enqueueClassify();
		return { classifyStarted: true };
	},
	shared: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		setSetting('shared_login', (await request.formData()).get('on') === '1' ? 'on' : 'off');
	}
};
