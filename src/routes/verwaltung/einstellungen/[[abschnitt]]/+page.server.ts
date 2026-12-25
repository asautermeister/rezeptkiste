import { error, fail, redirect } from '@sveltejs/kit';
import { getAccount, hashPassword } from '#lib/server/accounts.ts';
import { fetchDiscovery, OidcError } from '#lib/server/oidc.ts';
import { safeNext } from '#lib/server/session.ts';
import { resetSetting, safeMode, saveSetting, setting, settingSource } from '#lib/server/settings.ts';
import { hasDefault, hiddenSections, switchOn } from '#lib/server/features.ts';
import { config } from '#lib/server/config.ts';
import { enqueueMealieImport, enqueueTranslateAll, lastMealieRun, lastTranslateAllError, mealieRunning, translateAllRunning } from '#lib/server/jobs.ts';
import { publicEnabled, sharedRecipes, unshareRecipe } from '#lib/server/public.ts';
import { recipesToTranslate } from '#lib/server/recipes.ts';
import { settingSections } from '#lib/i18n/settings.ts';
import { SETTING_FIELDS, SETTING_SECTIONS, type SettingField } from '#lib/settings-schema.ts';
import { aiProvidersView, resetAiProviders, saveAiProviders } from '#lib/server/ai-providers.ts';
import { exampleStatus } from '#lib/server/examples.ts';
import type { Actions, PageServerLoad } from './$types';

const on = (v: string | undefined) => v === '1' || v === 'true';
const isSecret = (f: SettingField) => f.type === 'secret' || f.type === 'password';

/** Wert für das Formular – Geheimnisse nie herausgeben, nur ob sie gesetzt sind. */
function current(f: SettingField) {
	const v = setting(f.key);
	if (isSecret(f)) return '';
	if (f.type === 'bool') return switchOn(f) ? '1' : '';
	return v ?? (f.type === 'select' || f.type === 'multi' || f.type === 'time' ? (f.fallback ?? '') : '');
}

/** Ersteinrichtung (?einrichtung): die sichtbaren Abschnitte der Reihe nach, je einer pro Unterseite. */
function setupStep(section: string | null, hidden: string[], url: URL) {
	const mode = url.searchParams.get('einrichtung');
	if (mode === null) return null;
	const steps = SETTING_SECTIONS.map((s) => s.id).filter((id) => !hidden.includes(id));
	const done = '/verwaltung/einstellungen?einrichtung=fertig';
	const href = (i: number) => (i < steps.length ? `/verwaltung/einstellungen/${steps[i]}?einrichtung=1` : done);
	if (!section) {
		// Einstieg und alte Adressen (…&schritt=N)
		if (mode !== 'fertig') redirect(307, href(Math.max(0, Math.floor(Number(url.searchParams.get('schritt')) || 0))));
		return { index: steps.length, total: steps.length, prev: null, next: null };
	}
	const index = steps.indexOf(section);
	return { index, total: steps.length, prev: index > 0 ? href(index - 1) : null, next: href(index + 1) };
}

export const load: PageServerLoad = ({ locals, url, params }) => {
	if (locals.user?.role !== 'admin') error(403);
	const hidden = hiddenSections();
	// Ein Abschnitt pro Seite; ohne Abschnitt Ersteinrichtung bzw. Weiterleitung zum ersten
	const section = params.abschnitt ?? null;
	if (section && (!SETTING_SECTIONS.some((s) => s.id === section) || hidden.includes(section))) error(404, 'Nicht gefunden');
	const setup = setupStep(section, hidden, url);
	// PocketID steht eingeklappt auf der Seite „Anmeldung“, nur in der Ersteinrichtung ist es ein eigener Schritt
	if (section === 'pocketid' && !setup) redirect(307, '/verwaltung/einstellungen/anmeldung#pocketid');
	return {
		fields: Object.fromEntries(
			SETTING_FIELDS.map((f) => [
				f.key,
				{
					value: current(f),
					set: setting(f.key) !== undefined,
					source: settingSource(f.key),
					envSet: !!process.env[f.key]
				}
			])
		),
		section,
		/** KI-Anbieter der Reihe nach, ohne Keys */
		ai: section === 'erkennung' ? aiProvidersView() : null,
		/** Ersteinrichtung: Schritt mit Nachbarn; index = total heißt fertig */
		setup,
		/** Mealie: Import gleich unter den Einstellungen */
		mealie:
			section === 'mealie' && config.mealie
				? { host: new URL(config.mealie.url).host, running: mealieRunning(), last: lastMealieRun() }
				: null,
		/** Sprachen: fehlende Übersetzungen gleich hier nachholen */
		translate:
			section === 'sprachen' ? { n: recipesToTranslate().length, running: translateAllRunning(), error: lastTranslateAllError() } : null,
		/** Abschluss der Einrichtung: leere Kiste mit Beispielen füllen */
		offerExamples: !!setup && !setup.next && exampleStatus().offer,
		publicOn: section === 'oeffentlich' && publicEnabled(),
		/** Einzeln freigegebene Rezepte, zum Zurücknehmen; null = es sind ohnehin alle öffentlich */
		shared: section === 'oeffentlich' && config.publicRecipes && !config.publicRecipes.all ? sharedRecipes() : null,
		safeMode: safeMode(),
		callbackUrl: `${url.origin}/login/oidc/callback`,
		linked: !!getAccount(locals.user.id)?.oidc_sub
	};
};

function validate(f: SettingField, v: string, label = f.label): string | null {
	if (v === '') return null;
	if (v.length > 500) return `${label}: zu lang.`;
	if (f.type === 'url') {
		try {
			const u = new URL(v);
			if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error();
		} catch {
			return `${label}: bitte eine vollständige Adresse mit https:// angeben.`;
		}
	}
	if (f.type === 'number' && !(/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 3650)) return `${label}: bitte eine Zahl von 1 bis 3650.`;
	if (f.type === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return `${label}: bitte eine Uhrzeit wie 03:30.`;
	if (f.type === 'select' && !f.options!.some((o) => o.value === v)) return `${label}: ungültige Auswahl.`;
	if (f.type === 'multi' && !v.split(',').every((x) => f.options!.some((o) => o.value === x))) return `${label}: ungültige Auswahl.`;
	return null;
}

export const actions: Actions = {
	save: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		const form = await request.formData();
		const section = SETTING_SECTIONS.find((s) => s.id === form.get('section'));
		if (!section) return fail(400, { section: null, error: 'Unbekannter Bereich.' });
		if (section.id === 'erkennung') {
			const r = saveAiProviders(form);
			if ('error' in r) return fail(400, { section: section.id, error: r.error });
			const next = form.get('weiter');
			if (next) redirect(303, safeNext(String(next)));
			return { section: section.id, saved: r.changed ? 1 : 0 };
		}
		const shownLabels = new Map(settingSections(locals.uiLang).flatMap((s) => s.fields).map((x) => [x.key, x.label]));
		const labelOf = (f: SettingField) => shownLabels.get(f.key) ?? f.label;
		const shown = new Set(form.getAll('__field').map(String));
		const changes = new Map<string, string>();
		for (const f of section.fields) {
			// ausgeblendete Felder (z. B. Key des anderen Anbieters) bleiben unverändert
			if (!shown.has(f.key)) continue;
			let v: string;
			// Schalter mit Standard „an“: aus ausdrücklich als 0 speichern (leer hieße „Standard“)
			if (f.type === 'bool') v = form.get(f.key) ? '1' : hasDefault(f) ? '0' : '';
			else if (f.type === 'multi') {
				// in der Reihenfolge der Liste speichern, damit „die erste“ eindeutig ist
				const picked = new Set(form.getAll(f.key).map(String));
				v = f.options!.filter((o) => picked.has(o.value)).map((o) => o.value).join(',');
				if (!v) return fail(400, { section: section.id, error: `${labelOf(f)}: bitte mindestens eine auswählen.` });
			} else v = String(form.get(f.key) ?? '').trim();
			if (isSecret(f)) {
				if (form.get(`${f.key}__clear`)) v = '';
				else if (v === '') continue; // leer = behalten
			}
			const problem = validate(f, v, labelOf(f));
			if (problem) return fail(400, { section: section.id, error: problem });
			if (!isSecret(f) && (f.type === 'bool' ? (v === '1') === (current(f) === '1') : v === current(f))) continue;
			changes.set(f.key, v);
		}

		// Schutz vor dem Aussperren: „Nur über den Anbieter“ nur mit erreichbarem Anbieter und verknüpftem Konto
		const after = (k: string) => (changes.has(k) ? changes.get(k) || undefined : setting(k));
		const oidcTouched = ['OIDC_ONLY', 'OIDC_ISSUER', 'OIDC_CLIENT_ID'].some((k) => changes.has(k));
		if (on(after('OIDC_ONLY')) && oidcTouched) {
			const issuer = after('OIDC_ISSUER')?.replace(/\/+$/, '');
			if (!issuer || !after('OIDC_CLIENT_ID')) {
				return fail(400, { section: section.id, error: 'Für „Nur noch über den Anbieter“ müssen Adresse und Client-ID gesetzt sein.' });
			}
			if (changes.has('OIDC_ISSUER') && setting('OIDC_ONLY') && on(setting('OIDC_ONLY'))) {
				return fail(400, {
					section: section.id,
					error: 'Den Anbieter bitte nicht wechseln, solange „Nur noch über den Anbieter“ an ist – sonst passt keine Verknüpfung mehr. Erst ausschalten, wechseln, Konten neu verknüpfen.'
				});
			}
			if (!getAccount(locals.user.id)?.oidc_sub) {
				return fail(400, {
					section: section.id,
					error: 'Verknüpfe zuerst dein eigenes Konto unter „Mein Profil“ mit dem Anbieter – sonst sperrst du dich aus.'
				});
			}
		}
		// PocketID ausschalten: nicht, solange nur darüber angemeldet wird oder das eigene Konto kein Passwort hat
		if (changes.get('FEATURE_POCKETID') === '0') {
			if (on(setting('OIDC_ONLY'))) {
				return fail(400, { section: section.id, error: 'PocketID lässt sich nicht ausschalten, solange „Nur noch über den Anbieter“ an ist.' });
			}
			if (!getAccount(locals.user.id)?.password_hash) {
				return fail(400, { section: section.id, error: 'Gib dir zuerst unter „Mein Profil“ ein Passwort – sonst kommst du ohne PocketID nicht mehr hinein.' });
			}
		}
		if (changes.get('OIDC_ISSUER')) {
			try {
				await fetchDiscovery(changes.get('OIDC_ISSUER')!.replace(/\/+$/, ''));
			} catch (err) {
				return fail(400, { section: section.id, error: err instanceof OidcError ? err.message : 'Anbieter nicht erreichbar.' });
			}
		}

		for (const [k, v] of changes) {
			const f = SETTING_FIELDS.find((x) => x.key === k)!;
			if (f.type === 'password' && v) saveSetting(k, await hashPassword(v), 'hash');
			else saveSetting(k, v, f.type === 'secret' ? 'secret' : 'plain');
		}
		const next = form.get('weiter');
		if (next) redirect(303, safeNext(String(next)));
		return { section: section.id, saved: changes.size };
	},
	unpublish: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		unshareRecipe(Number((await request.formData()).get('recipe')));
		return { section: 'oeffentlich' };
	},
	mealie: ({ locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		if (!config.mealie) return fail(400, { section: 'mealie', error: 'Mealie ist nicht eingerichtet.' });
		enqueueMealieImport(locals.user.name);
		return { section: 'mealie', mealieStarted: true };
	},
	translate: ({ locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		enqueueTranslateAll();
		return { section: 'sprachen', translateStarted: true };
	},
	reset: async ({ request, locals }) => {
		if (locals.user?.role !== 'admin') error(403);
		const form = await request.formData();
		const key = String(form.get('reset') ?? '');
		if (key === 'AI_PROVIDERS') {
			resetAiProviders();
			return { section: 'erkennung', resetAi: true };
		}
		const f = SETTING_FIELDS.find((x) => x.key === key);
		if (!f) return fail(400, { section: null, error: 'Unbekannte Einstellung.' });
		const section = SETTING_SECTIONS.find((s) => s.fields.includes(f))!.id;
		// Zurücksetzen darf „Nur noch über den Anbieter“ nicht ohne verknüpftes Konto einschalten
		if (key === 'OIDC_ONLY' && on(process.env.OIDC_ONLY) && !getAccount(locals.user.id)?.oidc_sub) {
			return fail(400, { section, error: 'In der Konfiguration ist „Nur über den Anbieter“ an – erst dein Konto verknüpfen.' });
		}
		resetSetting(key);
		return { section, reset: f.label };
	}
};
