<script lang="ts">
	import { t, uiLocale } from '#lib/i18n/t.ts';
	import { unitLang } from '#lib/languages.ts';
	import { dayDate, shoppingLine, type ShoppingItem } from '#lib/plan.ts';
	import { buildIngredientList, fileName, toListItem, toPlainText } from '#lib/ingredient-list.ts';
	import { onMount, untrack } from 'svelte';
	import type { Snapshot } from '@sveltejs/kit';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const ul = $derived(unitLang(data.lang));
	const line = (s: ShoppingItem) => shoppingLine(s, ul, t('plan.asNeeded'));
	const keyOf = (s: ShoppingItem) => `${s.item}|${s.unit ?? ''}`;
	const fmtDay = (day: string, opts: Intl.DateTimeFormatOptions) =>
		dayDate(day).toLocaleDateString(uiLocale(), { ...opts, timeZone: 'UTC' });
	const range = $derived(
		data.from === data.to
			? fmtDay(data.from, { weekday: 'short', day: 'numeric', month: 'short' })
			: `${fmtDay(data.from, { weekday: 'short', day: 'numeric', month: 'short' })} – ${fmtDay(data.to, { weekday: 'short', day: 'numeric', month: 'short' })}`
	);

	/** Aktuelle Auswahl als Adresse – bleibt so auch nach einem Fehler beim Speichern erhalten */
	const recipeQuery = (list: { id: number; servings: number | null }[]) =>
		list.length ? list.map((r) => `rezept=${r.id}&portionen=${r.servings ?? ''}`).join('&') : 'rezept=';
	const query = $derived(data.recipes ? recipeQuery(data.recipes) : `von=${data.from}&tage=${data.days}`);

	// Speichern in: beim Wochenplan eine neue Liste, bei einzelnen Rezepten die neueste mit offenen Einträgen
	const newest = $derived(data.lists[0]);
	let into = $state('');
	$effect.pre(() => {
		into = data.recipes && newest?.open ? String(newest.id) : '';
	});

	// Abgehakt = „habe ich schon“. Grundzutaten (Salz, Öl …) sind anfangs abgehakt.
	let have = $state<Record<string, boolean>>({});
	let rangeKey = '';
	$effect.pre(() => {
		const k = data.recipes ? `r|${query}` : `${data.from}|${data.to}`;
		if (k === rangeKey) return;
		// Kommt nur ein Rezept dazu oder ändern sich Portionen, bleiben die Haken stehen
		const old = k.startsWith('r|') && rangeKey.startsWith('r|') ? untrack(() => have) : {};
		rangeKey = k;
		have = Object.fromEntries(data.items.map((s) => [keyOf(s), old[keyOf(s)] ?? s.pantry]));
	});
	export const snapshot: Snapshot<Record<string, boolean>> = {
		capture: () => have,
		restore: (v) => (have = v)
	};

	const missing = $derived(data.items.filter((s) => !have[keyOf(s)]));
	let title = $state('');
	const defaultTitle = $derived(
		(data.recipes ? `${t('shop.title')}: ${data.recipes.map((r) => r.title).join(', ')}` : `${t('shop.title')} ${range}`).slice(0, 100)
	);

	// Standardisierte Zutatenliste aus allem, was nicht abgehakt ist – für jedes Ziel dieselbe
	const list = $derived(
		buildIngredientList({
			title: title.trim() || defaultTitle,
			lang: ul,
			from: data.recipes ? null : data.from,
			to: data.recipes ? null : data.to,
			items: missing.map((s) => toListItem(s, ul, t('plan.asNeeded')))
		})
	);

	// Ziele im Browser: Teilen nur, wo das Gerät es kann (Handy: Bring!, Keep, Messenger …)
	let canShare = $state(false);
	onMount(() => (canShare = typeof navigator.share === 'function'));
	let done = $state<string | null>(null);
	function flash(key: string) {
		done = key;
		setTimeout(() => done === key && (done = null), 2000);
	}
	async function share() {
		try {
			await navigator.share({ title: list.title, text: toPlainText(list) });
		} catch {
			// abgebrochen – nichts zu tun
		}
	}
	async function copy() {
		await navigator.clipboard.writeText(toPlainText(list));
		flash('copy');
	}
	function download() {
		const url = URL.createObjectURL(new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' }));
		const a = Object.assign(document.createElement('a'), { href: url, download: fileName(list) });
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
		flash('file');
	}

	const fmtCreated = (iso: string) =>
		new Date(iso.replace(' ', 'T') + 'Z').toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
</script>

<svelte:head><title>{t('shop.title')} · Rezeptkiste</title></svelte:head>

{#if data.recipes?.length}
	<p class="back"><a href="/rezept/{data.recipes[0].id}">← {data.recipes[0].title}</a></p>
{:else}
	<p class="back"><a href="/wochenplan">← {t('plan.title')}</a></p>
{/if}
<h1>{t('shop.title')}</h1>
<p class="muted intro">{data.recipes ? t('shop.introRecipes') : t('shop.intro')}</p>

{#if data.recipes}
	<form class="card recipes" data-sveltekit-replacestate data-sveltekit-keepfocus data-sveltekit-noscroll>
		<h2>{t('shop.recipes')}</h2>
		{#each data.recipes as r (r.id)}
			<div class="recipe">
				<a href="/rezept/{r.id}">{r.title}</a>
				<input type="hidden" name="rezept" value={r.id} />
				<label>
					<input
						type="number"
						name="portionen"
						min="0.5"
						max="1000"
						step="0.5"
						inputmode="decimal"
						value={r.servings ?? r.recipe_servings ?? 1}
						aria-label={t('plan.servingsFor', r.title)}
						onchange={(e) => e.currentTarget.form?.requestSubmit()}
					/>
					<span class="muted">{r.recipe_servings ? (r.servings_unit ?? t('plan.servings')) : t('plan.times')}</span>
				</label>
				<a
					class="remove"
					href="?{recipeQuery(data.recipes.filter((x) => x.id !== r.id))}"
					data-sveltekit-replacestate
					data-sveltekit-noscroll
					aria-label={t('shop.removeRecipe', r.title)}>×</a
				>
			</div>
		{/each}
		{#if data.choices.length}
			<!-- Schlüssel: nach dem Hinzufügen steht die Auswahl wieder auf dem Platzhalter -->
			{#key query}
				<select name="rezept" aria-label={t('shop.addRecipe')} onchange={(e) => e.currentTarget.value && e.currentTarget.form?.requestSubmit()}>
					<option value="">{t('shop.addRecipe')}</option>
					{#each data.choices as c (c.id)}<option value={c.id}>{c.title}</option>{/each}
				</select>
			{/key}
		{/if}
		<noscript><button class="small">{t('shop.show')}</button></noscript>
	</form>
	<p class="switch"><a href="/einkaufsliste">{t('shop.fromPlan')}</a></p>
{:else}
<form class="card range" data-sveltekit-replacestate data-sveltekit-keepfocus>
	<label>
		{t('shop.from')}
		<input type="date" name="von" value={data.from} onchange={(e) => e.currentTarget.form?.requestSubmit()} />
	</label>
	<label>
		{t('shop.days')}
		<select name="tage" value={String(data.days)} onchange={(e) => e.currentTarget.form?.requestSubmit()}>
			{#each Array.from({ length: data.maxDays }, (_, i) => i + 1) as n}
				<option value={String(n)}>{t('shop.dayCount', n)}</option>
			{/each}
		</select>
	</label>
	<noscript><button class="small">{t('shop.show')}</button></noscript>
</form>

<p class="switch"><a href="/einkaufsliste?rezept=">{t('shop.toRecipes')}</a></p>
<p class="muted summary">{range}: {t('shop.summary', data.recipeCount, data.dayCount)}</p>
{/if}

{#if data.items.length}
	<section class="card checklist" aria-labelledby="check-title">
		<h2 id="check-title">{t('shop.checkTitle')}</h2>
		<p class="muted hint">{t('shop.checkHint')}</p>
		<ul>
			{#each data.items as s (keyOf(s))}
				<li class:have={have[keyOf(s)]}>
					<label>
						<input type="checkbox" bind:checked={have[keyOf(s)]} />
						<span>
							{line(s)}
							{#if s.pantry}<small class="muted tag">{t('plan.pantry')}</small>{/if}
							<small class="muted">{t('plan.forRecipes', s.recipes.join(', '))}</small>
						</span>
					</label>
				</li>
			{/each}
		</ul>
	</section>

	<form method="POST" action="?/send&{query}" class="card save">
		<p><strong>{t('shop.toBuy', missing.length, data.items.length)}</strong></p>
		<input type="hidden" name="list" value={JSON.stringify(list)} />
		{#if data.lists.length}
			<label>
				{t('shop.into')}
				<select name="into" bind:value={into}>
					<option value="">{t('shop.newList')}</option>
					{#each data.lists.slice(0, 10) as l (l.id)}
						<option value={String(l.id)}>{l.title} ({t('shop.openOf', l.open, l.total)})</option>
					{/each}
				</select>
			</label>
		{/if}
		{#if !into}
			<label>
				{t('shop.listName')}
				<input name="title" bind:value={title} placeholder={defaultTitle} maxlength="100" />
			</label>
		{/if}
		<h3>{t('shop.sendTo')}</h3>
		<div class="targets">
			{#each data.targets as target, i (target.id)}
				<button name="target" value={target.id} class:primary={i === 0} disabled={!missing.length}>{into && target.id === 'rezeptkiste' ? t('shop.saveInto') : t(target.label)}</button>
			{/each}
			{#if canShare}<button type="button" onclick={share} disabled={!missing.length}>{t('shop.share')}</button>{/if}
			<button type="button" onclick={copy} disabled={!missing.length}>{done === 'copy' ? t('plan.copied') : t('shop.copyText')}</button>
			<button type="button" onclick={download} disabled={!missing.length}>{done === 'file' ? t('shop.downloaded') : t('shop.download')}</button>
		</div>
		<p class="muted small-print">{t('shop.formatHint')}</p>
		{#if form?.shopError}<p class="error" role="alert">{form.shopError}</p>{/if}
		{#if form?.sent}<p class="ok" role="status">{form.sent}</p>{/if}
	</form>
{:else}
	<p class="card">{#if data.recipes}{data.recipes.length ? t('shop.noIngredients') : t('shop.nonePicked')}{:else}{data.recipeCount ? t('plan.noIngredients') : t('shop.nothingPlanned')} <a href="/wochenplan">{t('shop.toPlan')}</a>{/if}</p>
{/if}

{#if data.lists.length}
	<section class="saved" aria-labelledby="saved-title">
		<h2 id="saved-title">{t('shop.saved')}</h2>
		<ul>
			{#each data.lists as l (l.id)}
				<li>
					<a href="/einkaufsliste/{l.id}" class="card">
						<strong>{l.title}</strong>
						<small class="muted">
							{t('shop.openOf', l.open, l.total)} · {fmtCreated(l.created_at)}{#if l.created_by} · {l.created_by}{/if}
						</small>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.back {
		margin: 0 0 0.5rem;
	}
	h1 {
		margin-bottom: 0.25rem;
	}
	.intro {
		margin-top: 0;
	}
	.range {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		align-items: end;
	}
	.range label {
		display: grid;
		gap: 0.25rem;
	}
	.recipes {
		display: grid;
		gap: 0.6rem;
	}
	.recipes h2 {
		margin: 0;
		font-size: 1.2rem;
	}
	.recipe {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: center;
		gap: 0.25rem 0.75rem;
	}
	.recipe > a:first-child {
		overflow-wrap: anywhere;
	}
	.recipe label {
		grid-column: 1;
		grid-row: 2;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-weight: 400;
	}
	.recipe input[type='number'] {
		width: 5.5rem;
	}
	.recipe .remove {
		grid-row: 1 / span 2;
		grid-column: 2;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		font-size: 1.4rem;
		color: var(--muted);
		text-decoration: none;
	}
	.switch {
		margin: 0.6rem 0;
	}
	@media (min-width: 40rem) {
		.recipe {
			grid-template-columns: 1fr auto auto;
		}
		.recipe label {
			grid-column: 2;
			grid-row: 1;
		}
		.recipe .remove {
			grid-column: 3;
			grid-row: 1;
		}
	}
	.summary {
		margin: 0.75rem 0;
	}
	ul {
		list-style: none;
		padding: 0;
		margin: 0;
	}
	.checklist h2,
	.saved h2 {
		margin: 0;
		font-size: 1.2rem;
	}
	.hint {
		margin: 0.25rem 0 0.75rem;
	}
	.checklist ul {
		display: grid;
		gap: 0.15rem;
	}
	.checklist label {
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
		padding: 0.4rem 0;
		font-weight: 400;
		cursor: pointer;
	}
	.checklist input {
		width: 1.3rem;
		min-height: 1.3rem;
		height: 1.3rem;
		margin-top: 0.1rem;
		flex: none;
		accent-color: var(--accent);
	}
	.checklist small {
		display: block;
		font-size: 0.8rem;
	}
	.checklist small.tag {
		display: inline;
		margin-left: 0.3rem;
	}
	.have span {
		text-decoration: line-through;
		color: var(--muted);
	}
	.save {
		display: grid;
		gap: 0.6rem;
		margin-top: 0.75rem;
	}
	.save p {
		margin: 0;
	}
	.save label {
		display: grid;
		gap: 0.25rem;
	}
	.save h3 {
		font-size: 1rem;
		margin: 0.25rem 0 0;
	}
	.targets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.small-print {
		font-size: 0.8rem;
		margin: 0;
	}
	.ok {
		color: var(--ok);
		margin: 0;
	}
	.saved {
		margin-top: 1.5rem;
	}
	.saved ul {
		display: grid;
		gap: 0.5rem;
		margin-top: 0.6rem;
	}
	.saved a {
		display: grid;
		gap: 0.15rem;
		color: inherit;
		text-decoration: none;
	}
	.saved a:hover {
		border-color: var(--accent);
	}
</style>
