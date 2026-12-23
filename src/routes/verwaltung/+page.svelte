<script lang="ts">
	import { t, uiLang, uiLocale } from '#lib/i18n/t.ts';
	import { msg } from '#lib/i18n/messages.ts';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import AdminNav from '#lib/components/AdminNav.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let a = $derived(data.attention);
	let any = $derived(a.proxyHint || a.schema || a.failed.length || a.mealieError || a.nightlyError || a.classify || a.translate);

	// Uhrzeiten erst im Browser formatieren – in seiner Zeitzone, nicht in der des Servers
	let mounted = $state(false);
	onMount(() => {
		mounted = true;
		// Alte Links auf Abschnitte dieser Seite (z. B. /verwaltung#backup) zur neuen Unterseite
		if (location.hash === '#backup') goto('/verwaltung/daten', { replaceState: true });
	});
	const dateTime = (iso: string) =>
		mounted ? new Date(iso).toLocaleString(uiLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : '';
	const day = (iso: string) => (mounted ? new Date(iso).toLocaleDateString(uiLocale(), { dateStyle: 'medium' }) : '…');

	const failLabel = (fromWeb: boolean) => (fromWeb ? t('list.importFailed') : t('list.recognitionFailed'));
	/** Meldung ohne den Anfang, der schon in der Überschrift steht */
	function failText(r: { fromWeb: boolean; error: string | null }) {
		const text = r.error ? msg(uiLang(), r.error) : '';
		const start = `${failLabel(r.fromWeb)}: `;
		return text.startsWith(start) ? text.slice(start.length) : text;
	}

	let status = $derived.by((): Record<string, string> => {
		const s = data.areas;
		return {
			'/verwaltung/personen': t('admin.stPeople', s.persons) + (s.openInvites ? ` · ${t('admin.stInvites', s.openInvites)}` : ''),
			'/verwaltung/einstellungen/anmeldung': t('admin.sharedState', s.shared) + (s.pocketid ? ' · PocketID' : ''),
			'/verwaltung/einstellungen/funktionen': t('admin.stFeatures', s.featuresOn, s.featuresTotal),
			'/verwaltung/einstellungen/erkennung':
				s.ai.map((x) => msg(uiLang(), x)).join(' → ') || t('admin.noAi'),
			'/verwaltung/einstellungen/sprachen': s.languages.join(', '),
			'/verwaltung/einstellungen/oeffentlich': t('admin.stOn'),
			'/verwaltung/einstellungen/mealie': s.mealie ?? t('admin.stNotSetUp'),
			'/verwaltung/einstellungen/nachtbackup': s.nightlyAt ? t('admin.stNightly', day(s.nightlyAt)) : t('nightly.none'),
			'/verwaltung/daten': s.backupAt
				? t('admin.stBackup', day(s.backupAt))
				: t('admin.stStock', s.stock.recipes, s.stock.photos),
			'/verwaltung/system': `Version ${s.version}`
		};
	});
</script>

<svelte:head><title>{t('nav.admin')} · Rezeptkiste</title></svelte:head>

<h1>{t('nav.admin')}</h1>

{#if any}
	<section class="attention" aria-labelledby="attention">
		<h2 id="attention">{t('admin.attention')}</h2>
		<ul>
			{#if a.schema}
				<li>
					<div>
						<strong class="problem">{t('admin.attSchema')}</strong>
						<span class="detail">{t('admin.schema', a.schema.current)} {t('admin.expected', a.schema.latest)}</span>
					</div>
					<a class="button" href="/verwaltung/system">{t('admin.view')}</a>
				</li>
			{/if}
			{#if a.proxyHint}
				<li>
					<div>
						<strong class="problem">{t('admin.attProxy')}</strong>
						<span class="detail">{t('admin.proxyHint')}<br /><code>ADDRESS_HEADER=X-Forwarded-For</code> <code>XFF_DEPTH=1</code></span>
					</div>
				</li>
			{/if}
			{#each a.failed as r (r.id)}
				<li>
					<div>
						<strong class="problem">{failLabel(r.fromWeb)}: {r.title || `${t('recipe.recipe')} ${r.id}`}</strong>
						<span class="detail">{#if mounted}{dateTime(r.at)}{/if}{#if r.error}{mounted ? ' · ' : ''}{failText(r)}{/if}</span>
					</div>
					<a class="button" href="/rezept/{r.id}" aria-label="{t('admin.view')}: {r.title || `${t('recipe.recipe')} ${r.id}`}">{t('admin.view')}</a>
				</li>
			{/each}
			{#if a.failedMore}
				<li><a href="/?status=offen">{t('admin.attMore', a.failedMore)}</a></li>
			{/if}
			{#if a.mealieError}
				<li>
					<div>
						<strong class="problem">{t('admin.attMealie')}</strong>
						<span class="detail">{msg(uiLang(), a.mealieError)}</span>
					</div>
					<a class="button" href="/verwaltung/einstellungen/mealie" aria-label="{t('admin.view')}: Mealie">{t('admin.view')}</a>
				</li>
			{/if}
			{#if a.nightlyError}
				<li>
					<div>
						<strong class="problem">{t('admin.attNightly')}</strong>
						<span class="detail">{msg(uiLang(), a.nightlyError)}</span>
					</div>
					<a class="button" href="/verwaltung/daten" aria-label="{t('admin.view')}: {t('admin.data')}">{t('admin.view')}</a>
				</li>
			{/if}
			{#if a.classify}
				<li>
					<div>
						<strong>{t('admin.attClassify', a.classify.n)}</strong>
						{#if a.classify.running}<span class="detail">{t('admin.running')} {t('admin.reloadLater')}</span>
						{:else if a.classify.error}<span class="detail problem">{t('admin.lastAttempt', msg(uiLang(), a.classify.error))}</span>{/if}
					</div>
					{#if !a.classify.running}
						<form method="POST" action="/verwaltung/daten?/classify"><button>{t('admin.attClassifyDo')}</button></form>
					{/if}
				</li>
			{/if}
			{#if a.translate}
				<li>
					<div>
						<strong>{t('admin.attTranslate', a.translate.n)}</strong>
						{#if a.translate.running}<span class="detail">{t('admin.running')} {t('admin.reloadLater')}</span>
						{:else if a.translate.error}<span class="detail problem">{t('admin.lastAttempt', msg(uiLang(), a.translate.error))}</span>{/if}
					</div>
					{#if !a.translate.running}
						<form method="POST" action="/verwaltung/einstellungen/sprachen?/translate"><button>{t('admin.attTranslateDo')}</button></form>
					{/if}
				</li>
			{/if}
		</ul>
	</section>
{/if}

<AdminNav hidden={data.hiddenSections} current={page.url.pathname} variant="list" {status} />

<style>
	.attention {
		background: var(--warn-bg);
		border: 1px solid color-mix(in srgb, var(--warn-text) 35%, transparent);
		border-radius: var(--radius);
		padding: 0.9rem 1.1rem 0.4rem;
	}
	.attention h2 {
		margin: 0 0 0.25rem;
		font-size: 1.15rem;
		color: var(--warn-text);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem 1rem;
		padding: 0.6rem 0;
	}
	li + li {
		border-top: 1px solid color-mix(in srgb, var(--warn-text) 20%, transparent);
	}
	li > div {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	li > .button,
	li > form {
		flex: none;
	}
	strong {
		font-weight: 600;
	}
	.detail {
		display: block;
		font-size: 0.88rem;
	}
	.problem {
		color: var(--danger);
	}
	code {
		white-space: nowrap;
		margin-right: 0.5rem;
	}
</style>
