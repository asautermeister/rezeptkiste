<script lang="ts">
	import { enhance } from '$app/forms';
	import { t, uiLocale } from '#lib/i18n/t.ts';
	import { unitLang } from '#lib/languages.ts';
	import { dayDate, shoppingLine, type ShoppingItem } from '#lib/plan.ts';
	import { qtyToInput } from '#lib/qty.ts';
	import Placeholder from '#lib/components/Placeholder.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Mengen und Einheiten in der Sprache, in der die Rezepte gezeigt werden
	const ul = $derived(unitLang(data.lang));
	const fmtDay = (day: string, opts: Intl.DateTimeFormatOptions) =>
		dayDate(day).toLocaleDateString(uiLocale(), { ...opts, timeZone: 'UTC' });
	// Jahr am Anfang nur, wenn die Woche über Silvester geht
	const range = $derived.by(() => {
		const [first, last] = [data.days[0].day, data.days[6].day];
		const sameYear = first.slice(0, 4) === last.slice(0, 4);
		return `${fmtDay(first, { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) })} – ${fmtDay(last, { day: 'numeric', month: 'long', year: 'numeric' })}`;
	});

	const line = (s: ShoppingItem) => shoppingLine(s, ul, t('plan.asNeeded'));

	// Auswahl „+ Rezept“: immer nur für einen Tag offen
	let picking = $state<string | null>(null);
	let query = $state('');
	const matches = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const list = q ? data.recipes.filter((r) => r.title.toLowerCase().includes(q)) : data.recipes;
		return list.slice(0, 40);
	});
	function openPicker(day: string) {
		picking = picking === day ? null : day;
		query = '';
	}
	const focus = (el: HTMLInputElement) => el.focus();

	let copied = $state<string | null>(null);
	async function copyList(day: string, items: ShoppingItem[]) {
		await navigator.clipboard.writeText(items.map((s) => `- ${line(s)}`).join('\n'));
		copied = day;
		setTimeout(() => copied === day && (copied = null), 2000);
	}
</script>

<svelte:head><title>{t('plan.title')} · Rezeptkiste</title></svelte:head>

<h1>{t('plan.title')}</h1>
<p class="muted intro">{t('plan.intro')}</p>

<nav class="weeknav" aria-label={t('plan.title')}>
	<a href="?woche={data.prev}" class="button small" aria-label={t('plan.prev')}>←<span class="wide"> {t('plan.prev')}</span></a>
	<strong>{range}</strong>
	<a href="?woche={data.next}" class="button small" aria-label={t('plan.next')}><span class="wide">{t('plan.next')} </span>→</a>
	{#if data.monday !== data.thisWeek}<a href="?woche={data.thisWeek}" class="this-week">{t('plan.thisWeek')}</a>{/if}
	{#if data.features.einkaufsliste}
		<a href="/einkaufsliste" class="button small shop"><span aria-hidden="true">🛒</span>{t('shop.title')}</a>
	{/if}
</nav>

{#if form?.planError}<p class="notice error" role="alert">{form.planError}</p>{/if}

<!-- Die Formulare geben die Woche mit: Ihre Adresse ersetzt die der Seite, sonst käme die aktuelle Woche -->
<div class="days">
	{#each data.days as d (d.day)}
		{@const full = d.entries.length >= data.max}
		<section class="day card" class:today={d.day === data.today} aria-labelledby="day-{d.day}">
			<header>
				<h2 id="day-{d.day}">
					{fmtDay(d.day, { weekday: 'long' })}
					<small class="muted">{fmtDay(d.day, { day: 'numeric', month: 'short' })}</small>
					{#if d.day === data.today}<span class="badge">{t('plan.today')}</span>{/if}
				</h2>
				<small class="muted count">{t('plan.count', d.entries.length, data.max)}</small>
			</header>

			{#if d.entries.length}
				<ul class="entries">
					{#each d.entries as e (e.id)}
						{@const current = e.servings ?? e.recipe_servings ?? 1}
						<li>
							<a href="/rezept/{e.recipe_id}" class="thumb" tabindex="-1" aria-hidden="true">
								{#if e.thumb_photo_id}
									<img src="/foto/{e.thumb_photo_id}/thumb" alt="" loading="lazy" />
								{:else}
									<Placeholder course={e.course} compact />
								{/if}
							</a>
							<div class="entry">
								<a href="/rezept/{e.recipe_id}" class="title">{e.title}</a>
								<form
									method="POST"
									action="?/servings&woche={data.monday}"
									use:enhance={() => ({ update }) => update({ reset: false })}
									class="servings"
									role="group"
									aria-label={t('plan.servingsFor', e.title)}
								>
									<input type="hidden" name="id" value={e.id} />
									<button name="set" value={String(Math.max(1, current - 1))} class="small step" disabled={current <= 1} aria-label={t('home.less')}>−</button>
									<input
										name="servings"
										inputmode="decimal"
										value={qtyToInput(current)}
										onchange={(ev) => ev.currentTarget.form?.requestSubmit()}
										onkeydown={(ev) => {
											// Enter würde sonst den ersten Knopf (−) auslösen
											if (ev.key === 'Enter') {
												ev.preventDefault();
												ev.currentTarget.form?.requestSubmit();
											}
										}}
										aria-label={e.recipe_servings ? t('plan.servings') : t('plan.times')}
									/>
									<button name="set" value={String(Math.floor(current) + 1)} class="small step" aria-label={t('recipe.more')}>+</button>
									<span class="muted">{e.recipe_servings ? (e.servings_unit ?? t('plan.servings')) : t('plan.times')}</span>
								</form>
							</div>
							<form method="POST" action="?/remove&woche={data.monday}" use:enhance>
								<input type="hidden" name="id" value={e.id} />
								<button class="link remove" aria-label={t('plan.remove', e.title)} title={t('plan.remove', e.title)}>✕</button>
							</form>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted empty">{t('plan.empty')}</p>
			{/if}

			{#if !full}
				<button
					type="button"
					class="button small add"
					aria-expanded={picking === d.day}
					aria-label={t('plan.addTo', fmtDay(d.day, { weekday: 'long', day: 'numeric', month: 'long' }))}
					onclick={() => openPicker(d.day)}>{picking === d.day ? t('plan.close') : t('plan.add')}</button
				>
				{#if picking === d.day}
					<div class="picker">
						{#if data.recipes.length}
							<input type="search" bind:value={query} placeholder={t('plan.search')} aria-label={t('plan.search')} use:focus />
							<form
								method="POST"
								action="?/add&woche={data.monday}"
								use:enhance={() =>
									async ({ update, result }) => {
										await update();
										if (result.type === 'success') picking = null;
									}}
							>
								<input type="hidden" name="day" value={d.day} />
								<ul class="choices">
									{#each matches as r (r.id)}
										<li><button name="recipe" value={r.id} class="link">{r.title}</button></li>
									{:else}
										<li class="muted">{t('plan.noMatch')}</li>
									{/each}
								</ul>
							</form>
						{:else}
							<p class="muted">{t('plan.noRecipes')}</p>
						{/if}
					</div>
				{/if}
			{/if}

			{#if d.entries.length}
				<details class="shopping">
					<summary>{t('plan.ingredients', d.shopping.length)}</summary>
					{#if d.shopping.length}
						{@const main = d.shopping.filter((s) => !s.pantry)}
						{@const pantry = d.shopping.filter((s) => s.pantry)}
						<ul>
							{#each main as s (s.item + s.unit)}
								<li>
									{line(s)}
									{#if d.entries.length > 1}<small class="muted">{t('plan.forRecipes', s.recipes.join(', '))}</small>{/if}
								</li>
							{/each}
						</ul>
						{#if pantry.length}
							<h3>{t('plan.pantry')}</h3>
							<ul class="pantry">
								{#each pantry as s (s.item + s.unit)}<li>{line(s)}</li>{/each}
							</ul>
						{/if}
						<button type="button" class="button small" onclick={() => copyList(d.day, d.shopping)}>
							{copied === d.day ? t('plan.copied') : t('plan.copy')}
						</button>
					{:else}
						<p class="muted">{t('plan.noIngredients')}</p>
					{/if}
				</details>
			{/if}
		</section>
	{/each}
</div>

<style>
	h1 {
		margin-bottom: 0.25rem;
	}
	.intro {
		margin-top: 0;
	}
	.weeknav {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		margin: 1rem 0;
	}
	.weeknav strong {
		font-family: var(--serif);
		font-size: 1.1rem;
		text-align: center;
	}
	.weeknav .button {
		text-decoration: none;
	}
	.this-week {
		font-size: 0.9rem;
	}
	.weeknav .shop {
		gap: 0.35rem;
		margin-left: auto;
	}
	@media (max-width: 559px) {
		.wide {
			display: none;
		}
		.weeknav strong {
			flex: 1;
			font-size: 1rem;
		}
	}
	.days {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
		gap: 0.75rem;
		align-items: start;
	}
	.day {
		display: grid;
		gap: 0.6rem;
		padding: 0.85rem;
	}
	.day.today {
		border-color: var(--accent);
	}
	.day header {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 0.5rem;
	}
	h2 {
		margin: 0;
		font-size: 1.15rem;
	}
	h2 small {
		font-family: var(--sans);
		font-size: 0.85rem;
		font-weight: 400;
	}
	.count {
		white-space: nowrap;
	}
	.empty {
		margin: 0;
	}
	ul {
		list-style: none;
		padding: 0;
		margin: 0;
	}
	.entries {
		display: grid;
		gap: 0.5rem;
	}
	.entries li {
		display: grid;
		grid-template-columns: 48px 1fr auto;
		gap: 0.6rem;
		align-items: center;
	}
	.thumb {
		display: block;
		width: 48px;
		height: 48px;
		border-radius: 8px;
		overflow: hidden;
		background: var(--accent-soft);
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.entry {
		min-width: 0;
	}
	.title {
		display: block;
		font-weight: 600;
		color: inherit;
		overflow-wrap: anywhere;
	}
	.servings {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		font-size: 0.85rem;
		margin-top: 0.25rem;
	}
	.servings input {
		width: 3rem;
		min-height: 32px;
		height: 32px;
		padding: 0.15rem 0.3rem;
		font-size: 0.9rem;
		text-align: center;
	}
	.step {
		width: 32px;
		min-height: 32px;
		height: 32px;
		padding: 0;
		justify-content: center;
		font-size: 1rem;
	}
	.servings span {
		margin-left: 0.15rem;
	}
	.remove {
		padding: 0.4rem 0.55rem;
		color: var(--muted);
		text-decoration: none;
	}
	.remove:hover {
		color: var(--danger);
	}
	.add {
		justify-self: start;
	}
	.picker {
		display: grid;
		gap: 0.4rem;
	}
	.choices {
		max-height: 14rem;
		overflow-y: auto;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		padding: 0.25rem 0;
	}
	.choices li {
		padding: 0 0.6rem;
	}
	.choices button {
		display: block;
		width: 100%;
		text-align: left;
		padding: 0.45rem 0;
		text-decoration: none;
		color: var(--text);
	}
	.choices button:hover,
	.choices button:focus-visible {
		color: var(--accent);
	}
	.shopping {
		border-top: 1px solid var(--border);
		padding-top: 0.5rem;
	}
	.shopping ul {
		display: grid;
		gap: 0.3rem;
		margin: 0.5rem 0;
	}
	.shopping li small {
		display: block;
		font-size: 0.8rem;
	}
	.shopping h3 {
		font-size: 0.95rem;
		margin: 0.75rem 0 0;
	}
	.pantry {
		color: var(--muted);
	}
</style>
