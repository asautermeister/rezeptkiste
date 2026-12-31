<script lang="ts">
	import { t, uiLang, uiLocale } from '#lib/i18n/t.ts';
	import { msg } from '#lib/i18n/messages.ts';
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// Uhrzeiten erst im Browser formatieren – in seiner Zeitzone, nicht in der des Servers
	let mounted = $state(false);
	onMount(() => (mounted = true));
	const dateTime = (iso: string | null) =>
		iso && mounted ? new Date(iso).toLocaleString(uiLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : '';
	function since(iso: string) {
		const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
		if (min < 60) return `${min} min`;
		const h = Math.floor(min / 60);
		if (h < 48) return `${h} h ${min % 60} min`;
		return t('admin.days', Math.floor(h / 24));
	}
	const bytes = (n: number) =>
		n >= 1024 ** 3
			? `${(n / 1024 ** 3).toLocaleString(uiLocale(), { maximumFractionDigits: 1 })} GB`
			: n >= 1024 ** 2
				? `${Math.round(n / 1024 ** 2).toLocaleString(uiLocale())} MB`
				: `${Math.max(1, Math.round(n / 1024)).toLocaleString(uiLocale())} KB`;
	const n = (v: number, one: string, many: string) => `${v.toLocaleString(uiLocale())} ${v === 1 ? one : many}`;
</script>

<svelte:head><title>{t('admin.system')} · {t('nav.admin')} · Rezeptkiste</title></svelte:head>

<h1>{t('admin.system')}</h1>

<section class="card about">
	<dl>
		<dt>Version</dt>
		<dd>
			<strong>{data.about.version}</strong>
			{#if data.about.commit}
				<span class="muted">(Commit {data.about.commit}{#if data.about.built && mounted}{t('admin.built', dateTime(data.about.built))}{/if})</span>
			{:else}
				<span class="muted">{t('admin.dev')}</span>
			{/if}
			<br /><a href="https://github.com/asautermeister/rezeptkiste/releases" target="_blank" rel="noopener">{t('admin.releases')}</a>
		</dd>
		<dt>{t('admin.upSince')}</dt>
		<dd>{#if mounted}{dateTime(data.about.startedAt)} <span class="muted">({since(data.about.startedAt)})</span>{/if}</dd>
		<dt>{t('admin.extractor')}</dt>
		<dd>
			{#each data.about.extractor as x, i (i)}
				{#if i}<br />{/if}
				{#if data.about.extractor.length > 1}{i + 1}.{' '}{/if}{msg(uiLang(), x.label)}{#if x.model}{' '}· {x.model}{/if}
				{#if x.detail}<br /><span class="muted">{msg(uiLang(), x.detail)}</span>{/if}
			{:else}
				<span class="muted">{t('admin.noAi')}</span>
			{/each}
		</dd>
		<dt>{t('admin.background')}</dt>
		<dd>
			{data.about.jobs.queued ? t('admin.queued', data.about.jobs.queued) : t('admin.idle')} ·
			<span class={{ 'error-text': data.about.jobs.errors7d > 0 }}>{t('admin.errors7d', data.about.jobs.errors7d)}</span>
			{#if data.about.jobs.recentErrors.length}
				<details class="job-errors">
					<summary>{data.about.jobs.errors7d > data.about.jobs.recentErrors.length ? t('admin.viewLast', data.about.jobs.recentErrors.length) : t('admin.view')}</summary>
					<ul>
						{#each data.about.jobs.recentErrors as e (e.id)}
							<li>
								<span class="muted">{#if mounted}{dateTime(e.finishedAt)}{' · '}{/if}{t('admin.job', e.type)}</span>
								{#if e.recipeId}
									· <a href="/rezept/{e.recipeId}">{e.title || `${t('recipe.recipe')} ${e.recipeId}`}</a>
									{#if (e.type === 'extract' || e.type === 'import') && e.recipeStatus && e.recipeStatus !== 'error'}<span class="muted">{e.recipeStatus === 'processing' ? t('admin.nowWorking') : t('admin.nowDone')}</span>{/if}
								{:else if e.type === 'extract' || e.type === 'import'}
									<span class="muted">{t('admin.recipeDeleted')}</span>
								{/if}
								<br /><span class="error-text">{e.error}</span>
							</li>
						{/each}
					</ul>
				</details>
			{/if}
		</dd>
		<dt>{t('admin.stock')}</dt>
		<dd>
			{n(data.about.stock.recipes, t('recipe.recipe'), t('admin.recipesWord'))} · {n(data.about.stock.photos, t('new.photo'), t('admin.photosWord'))} ·
			{n(data.about.stock.persons, t('admin.person'), t('admin.persons'))}
		</dd>
		<dt>{t('admin.storage')}</dt>
		<dd>{t('admin.photosWord')} {bytes(data.about.storage.photos)} · {t('admin.database')} {bytes(data.about.storage.db)}</dd>
		<dt>{t('admin.database')}</dt>
		<dd>
			{t('admin.schema', data.about.schema.current)}{#if data.about.schema.current !== data.about.schema.latest}
				<span class="error-text">{t('admin.expected', data.about.schema.latest)}</span>{/if}
		</dd>
		<dt>{t('admin.login')}</dt>
		<dd>
			{t('admin.sharedState', data.about.login.shared)} ·
			{n(data.about.login.ownLogins, t('admin.ownLogin'), t('admin.ownLogins'))}
		</dd>
		<dt>SESSION_SECRET</dt>
		<dd>{data.about.secretFromEnv ? t('admin.secretEnv') : t('admin.secretFile')}</dd>
		<dt>{t('admin.runtime')}</dt>
		<dd>Node.js {data.about.node}</dd>
	</dl>
</section>

<style>
	.about dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.5rem 1.25rem;
		margin: 0;
	}
	.about dt {
		color: var(--muted);
	}
	.about dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.error-text {
		color: var(--danger);
	}
	.job-errors summary {
		cursor: pointer;
		margin-top: 0.3rem;
	}
	.job-errors ul {
		margin: 0.4rem 0 0;
		padding-left: 1.1rem;
		display: grid;
		gap: 0.5rem;
		font-size: 0.9rem;
	}
	@media (max-width: 520px) {
		.about dl {
			grid-template-columns: 1fr;
			gap: 0.1rem;
		}
		.about dd {
			margin-bottom: 0.6rem;
		}
	}
</style>
