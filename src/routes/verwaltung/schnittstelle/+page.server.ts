import { error, fail } from '@sveltejs/kit';
import { createToken, listTokens, revokeToken } from '#lib/server/api.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	requireFeature('api');
	if (locals.user?.role !== 'admin') error(403);
	return { tokens: listTokens(), address: url.origin };
};

export const actions: Actions = {
	create: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		const name = String((await request.formData()).get('name') ?? '');
		const r = createToken(name, locals.user.id);
		if ('error' in r) return fail(400, { error: r.error, name });
		return { created: r };
	},
	revoke: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		revokeToken(Number((await request.formData()).get('id')));
	}
};
