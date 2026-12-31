<script lang="ts">
	import { t, courseName } from '#lib/i18n/t.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const link = (gang: string | null) => {
		const p = new URLSearchParams();
		if (data.q) p.set('q', data.q);
		if (gang) p.set('gang', gang);
		const s = p.toString();
		return s ? `/oeffentlich?${s}` : '/oeffentlich';
	};
	let withPhotos = $derived(data.recipes.some((r) => r.photo));
</script>

<svelte:head><title>{t('recipe.all')} · Rezeptkiste</title></svelte:head>

<h1>{t('recipe.all')}</h1>

<form method="GET" class="search" role="search">
	{#if data.course}<input type="hidden" name="gang" value={data.course} />{/if}
	<input type="search" name="q" value={data.q} placeholder={t('pub.searchPlaceholder')} aria-label={t('pub.search')} />
	<button>{t('pub.search')}</button>
</form>

{#if data.courses.length > 1}
	<nav class="courses" aria-label={t('home.course')}>
		<a href={link(null)} class={{ on: !data.course }}>{t('pub.all')}</a>
		{#each data.courses as c (c)}
			<a href={link(c)} class={{ on: data.course === c }}>{courseName(c)}</a>
		{/each}
	</nav>
{/if}

<p class="muted">
	{#if data.q || data.course}
		{t('pub.xOfY', data.recipes.length, data.total)} · <a href="/oeffentlich">{t('pub.showAll')}</a>
	{:else}
		{t('pub.total', data.total)}
	{/if}
</p>

{#if data.recipes.length === 0}
	<p>{data.total ? t('home.noneFound') : t('pub.none')}</p>
{:else}
	<ul class={['list', { photos: withPhotos }]}>
		{#each data.recipes as r (r.id)}
			<li>
				<a href="/oeffentlich/{r.id}" class="card item">
					{#if withPhotos}
						{#if r.photo}
							<img src="/oeffentlich/foto/{r.photo}/thumb" alt="" loading="lazy" width="64" height="64" />
						{:else}
							<span class="ph" aria-hidden="true"></span>
						{/if}
					{/if}
					<span class="text">
						<strong>{r.title}</strong>
						<small class="muted">
							{[r.course ? courseName(r.course) : null, r.origin ? t('common.from', r.origin) : null].filter(Boolean).join(' · ')}
						</small>
					</span>
				</a>
			</li>
		{/each}
	</ul>
{/if}

<style>
	h1 {
		margin: 0 0 0.75rem;
	}
	.search {
		display: flex;
		gap: 0.5rem;
		margin-bottom: 0.75rem;
	}
	.search input {
		flex: 1;
		min-width: 0;
	}
	.courses {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-bottom: 0.5rem;
	}
	.courses a {
		display: inline-flex;
		align-items: center;
		min-height: 36px;
		padding: 0 0.8rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text);
		text-decoration: none;
		font-size: 0.92rem;
	}
	.courses a.on {
		background: var(--accent);
		border-color: var(--accent);
		color: #fff;
	}
	.list {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
		gap: 0.6rem;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		min-height: 56px;
		padding: 0.6rem 0.8rem;
		color: var(--text);
		text-decoration: none;
	}
	.item:hover strong {
		color: var(--accent);
	}
	.item img,
	.ph {
		flex: none;
		width: 64px;
		height: 64px;
		border-radius: 6px;
		object-fit: cover;
		background: var(--accent-soft);
	}
	.text {
		display: grid;
		gap: 0.15rem;
		min-width: 0;
	}
	.text strong {
		overflow-wrap: anywhere;
	}
</style>
