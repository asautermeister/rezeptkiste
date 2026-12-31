import { error, fail } from '@sveltejs/kit';
import { API_SCOPES } from '#lib/api-scopes.ts';
import { createToken, listTokens, revokeToken } from '#lib/server/api.ts';
import { featureEnabled, requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url, setHeaders }) => {
	requireFeature('api');
	if (locals.user?.role !== 'admin') error(403);
	// Nach dem Anlegen steht das Token auf der Seite – nichts davon zwischenspeichern
	setHeaders({ 'Cache-Control': 'no-store' });
	const mcp = featureEnabled('mcp');
	return {
		tokens: listTokens(),
		mcp,
		scopes: API_SCOPES.filter((x) => mcp || x !== 'rezepte'),
		address: url.origin,
		insecure: url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
	};
};

export const actions: Actions = {
	create: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		const form = await request.formData();
		const name = String(form.get('name') ?? '');
		const scopes = form.getAll('scope').map(String);
		const r = createToken(name, scopes, locals.user);
		if ('error' in r) return fail(400, { error: r.error, name, scopes });
		return { created: r };
	},
	revoke: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		revokeToken(Number((await request.formData()).get('id')), locals.user.name);
	}
};
