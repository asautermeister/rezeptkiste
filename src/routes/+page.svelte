<script lang="ts">
	import { t, tagName, groupName, courseName } from '#lib/i18n/t.ts';
	import { invalidateAll } from '$app/navigation';
	import BakeTile from '#lib/components/BakeTile.svelte';
	import Dice from '#lib/components/Dice.svelte';
	import LetterBar, { letterOf } from '#lib/components/LetterBar.svelte';
	import Placeholder from '#lib/components/Placeholder.svelte';
	import { page } from '$app/state';
	import { isUsable } from '#lib/status.ts';
	import { rememberList } from '#lib/browse.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let f = $derived(data.filter);
	let active = $derived(
		f.tags.length + f.courses.length + (f.quick ? 1 : 0) + (f.origin ? 1 : 0) + (f.creator ? 1 : 0) + (f.status ? 1 : 0)
	);
	// Pro Gruppe erst die häufigsten zeigen, Rest hinter „mehr“
	const MAX_CHIPS = 8;
	let expanded = $state<Record<string, boolean>>({});
	let filtered = $derived(active > 0 || f.q !== '');
	// nur beim ersten Laden aufklappen, danach bestimmt der Nutzer
	// svelte-ignore state_referenced_locally
	let filtersOpen = $state(active > 0);
	// Suchfeld: kurz warten, bis man fertig getippt hat, und den Text nicht vom Server überschreiben
	// lassen, solange man darin tippt (sonst gehen bei langsamer Antwort Buchstaben verloren)
	let searchInput: HTMLInputElement | undefined = $state();
	let typing: ReturnType<typeof setTimeout> | undefined;
	function onSearchInput(e: Event & { currentTarget: HTMLInputElement }) {
		const form = e.currentTarget.form;
		clearTimeout(typing);
		typing = setTimeout(() => form?.requestSubmit(), 300);
	}
	$effect(() => {
		const q = f.q;
		// Wert nur setzen, solange man nicht gerade darin tippt (z. B. „Zurücksetzen“, Zurück-Taste)
		if (searchInput && document.activeElement !== searchInput) searchInput.value = q;
	});
	$effect(() => () => clearTimeout(typing));
	let pending = $derived(data.recipes.some((r) => r.status === 'processing'));

	// Reihenfolge fürs Blättern in der Detailansicht merken (mit aktueller Suche und Filter)
	$effect(() => {
		rememberList(
			data.recipes.filter((r) => isUsable(r.status)),
			page.url.pathname + page.url.search
		);
	});

	// Buchstabenleiste: nur bei alphabetischer, längerer Liste. Ungeprüfte stehen vorne und zählen nicht mit.
	const LETTERS_FROM = 20;
	let firstByLetter = $derived.by(() => {
		const first = new Map<string, number>();
		if (f.sort !== 'az' || data.recipes.length < LETTERS_FROM) return first;
		for (const r of data.recipes) {
			const l = r.status === 'ready' && letterOf(r.title);
			if (l && !first.has(l)) first.set(l, r.id);
		}
		return first;
	});
	let hit = $state<string | null>(null);
	let hitTimer: ReturnType<typeof setTimeout> | undefined;
	function jump(letter: string, focus: boolean) {
		const li = document.getElementById(`r${firstByLetter.get(letter)}`);
		if (!li) return;
		li.scrollIntoView({ block: 'start' });
		if (focus) li.querySelector('a')?.focus({ preventScroll: true });
		// Der Buchstabe beginnt oft mitten in einer Reihe: seine Rezepte kurz hervorheben
		hit = letter;
		clearTimeout(hitTimer);
		hitTimer = setTimeout(() => (hit = null), 1800);
	}
	$effect(() => () => clearTimeout(hitTimer));

	// Backvorgänge: Restzeit läuft im Browser mit (Uhrzeit in der Zeitzone des Handys)
	let now = $state(0);
	$effect(() => {
		if (!data.bakes.length) return;
		now = Date.now();
		const iv = setInterval(() => (now = Date.now()), 30_000);
		return () => clearInterval(iv);
	});

	$effect(() => {
		if (!pending) return;
		const timer = setInterval(() => invalidateAll(), 4000);
		return () => clearInterval(timer);
	});
</script>

<svelte:head><title>Rezeptkiste</title></svelte:head>

<div class="top">
<form
	class="search"
	role="search"
	data-sveltekit-reset="false"
	data-sveltekit-replacestate
	onformdata={(e) => {
		// leere Felder nicht in die URL schreiben
		for (const [k, v] of [...e.formData]) if (v === '') e.formData.delete(k);
	}}
	onchange={(e) => {
		clearTimeout(typing);
		e.currentTarget.requestSubmit();
	}}
>
	<input
		type="search"
		name="q"
		bind:this={searchInput}
		placeholder={t('home.searchPlaceholder')}
		aria-label={t('home.searchLabel')}
		oninput={onSearchInput}
	/>

	<details class="filters" bind:open={filtersOpen}>
		<summary>
			{t('home.filter')}{#if active}<span class="count">{active}</span>{/if}
		</summary>
		<div class="panel">
			<fieldset class="chips">
				<legend>{t('home.course')}</legend>
				{#each data.options.courses as c (c.key)}
					<label class="chip">
						<input type="checkbox" name="gang" value={c.key} checked={f.courses.includes(c.key)} />
						<span>{courseName(c.key)} <small>{c.n}</small></span>
					</label>
				{/each}
				{#if data.options.quick}
					<label class="chip">
						<input type="checkbox" name="schnell" value="1" checked={f.quick} />
						<span>{t('home.quick')} <small>{data.options.quick}</small></span>
					</label>
				{/if}
			</fieldset>
			{#each data.options.groups as g (g.key)}
				{const selected = $derived((key: string) => f.tags.some((x) => x.toLowerCase() === key.toLowerCase()))}
				{const open = $derived(expanded[g.key] || g.tags.length <= MAX_CHIPS + 2)}
				{const shown = $derived(open ? g.tags : g.tags.filter((tg, i) => i < MAX_CHIPS || selected(tg.key)))}
				<fieldset class={['chips', { free: g.key === 'weitere' }]}>
					<legend>{groupName(g.key, g.label)}</legend>
					{#each shown as tg (tg.key)}
						<label class="chip">
							<input type="checkbox" name="tag" value={tg.key} checked={selected(tg.key)} />
							<span>{tagName(tg.key)} <small>{tg.n}</small></span>
						</label>
					{/each}
					{#if g.tags.length > shown.length || (open && g.tags.length > MAX_CHIPS + 2)}
						<button type="button" class="link more" onclick={() => (expanded[g.key] = !expanded[g.key])}>
							{open ? t('home.less') : t('home.more', g.tags.length - shown.length)}
						</button>
					{/if}
				</fieldset>
			{/each}
			<div class="selects">
				<label>
					{t('home.from')}
					<select name="von" value={f.origin}>
						<option value="">{t('home.all')}</option>
						{#each data.options.origins as o}<option value={o}>{o}</option>{/each}
						{#if f.origin && !data.options.origins.includes(f.origin)}<option value={f.origin}>{f.origin}</option>{/if}
					</select>
				</label>
				<label>
					{t('home.addedBy')}
					<select name="erfasst" value={f.creator}>
						<option value="">{t('home.all')}</option>
						{#each data.options.creators as c}<option value={c}>{c}</option>{/each}
						{#if f.creator && !data.options.creators.includes(f.creator)}<option value={f.creator}>{f.creator}</option>{/if}
					</select>
				</label>
				<label>
					{t('home.status')}
					<select name="status" value={f.status ?? ''}>
						<option value="">{t('home.all')}</option>
						<option value="offen">{t('home.toReview')}</option>
					</select>
				</label>
				<label>
					{t('home.sort')}
					<select name="sort" value={f.sort === 'neu' ? 'neu' : ''}>
						<option value="">A–Z</option>
						<option value="neu">{t('home.newest')}</option>
					</select>
				</label>
			</div>
		</div>
	</details>
</form>
{#if (data.recipes.length || filtered) && (data.features.wuerfeln || data.features.reste)}
	<!-- außerhalb des Suchformulars, sonst löst der Dialog dessen onchange aus -->
	<div class="ideas">
		{#if data.features.wuerfeln}<Dice />{/if}
		{#if data.features.reste}
			<a href="/reste" class="button reste" aria-label={t('home.leftoversLabel')}>
				<span aria-hidden="true">🥕</span>
				<span class="long">{t('home.leftovers')}</span><span class="short">{t('home.leftoversShort')}</span>
			</a>
		{/if}
	</div>
{/if}
</div>

{#if data.bakes.length && !filtered}
	<section class="baking" aria-labelledby="baking-title">
		<h2 id="baking-title">{t('bake.running')} <a href="/backen" class="small-link">{t('bake.log')}</a></h2>
		<ul>
			{#each data.bakes as b (b.id)}<li><BakeTile bake={b} {now} /></li>{/each}
		</ul>
	</section>
{/if}

{#if filtered}
	<p class="result muted">
		{t('common.recipes', data.recipes.length)}
		<a href="/">{t('home.reset')}</a>
	</p>
{/if}

{#if page.url.searchParams.has('beispiele') && data.user?.role === 'admin' && data.recipes.length}
	<p class="notice" role="status">
		{t('examples.added')} <a href="/verwaltung/daten">{t('admin.data')}</a>
	</p>
{/if}

{#if data.recipes.length === 0}
	<div class="empty card">
		{#if filtered}
			<p>{t('home.noneFound')}</p>
			<p class="muted">{t('home.noneFoundHint')}</p>
		{:else}
			<h2>{t('home.empty')}</h2>
			<p class="muted">{t('home.emptyHint')}</p>
			<a class="button primary" href="/neu">{t('home.first')}</a>
			{#if data.user?.role === 'admin'}
				<form method="POST" action="/verwaltung/daten?/addExamples" class="examples">
					<button>{t('examples.add')}</button>
					<p class="muted">{t('examples.text')}</p>
				</form>
			{/if}
		{/if}
	</div>
{:else}
	<div class={{ lettered: firstByLetter.size > 1 }}>
	<ul class="grid">
		{#each data.recipes as r (r.id)}
			<li id="r{r.id}" class={{ hit: hit && r.status === 'ready' && letterOf(r.title) === hit }}>
				<a href={r.status === 'review' ? `/rezept/${r.id}/bearbeiten` : `/rezept/${r.id}`} class="tile">
					{#if r.thumb_photo_id}
						<img src="/foto/{r.thumb_photo_id}/thumb" alt="" loading="lazy" />
					{:else}
						<div class="placeholder"><Placeholder course={r.course} /></div>
					{/if}
					<div class="meta">
						<strong>{r.title}</strong>
						{#if r.origin}<small class="origin">{t('common.from', r.origin)}</small>{/if}
						{#if r.status !== 'ready'}
							<span class="badge {r.status}">{t('status.name', r.status)}</span>
						{/if}
						{#if r.tags}<small class="muted">{r.tags.split(', ').map(tagName).join(', ')}</small>{/if}
					</div>
				</a>
			</li>
		{/each}
	</ul>
	{#if firstByLetter.size > 1}<LetterBar present={new Set(firstByLetter.keys())} onjump={jump} />{/if}
	</div>
{/if}

<style>
	.examples {
		margin-top: 1.25rem;
	}
	.examples p {
		margin: 0.5rem 0 0;
		font-size: 0.9rem;
	}
	.baking {
		margin-bottom: 1.25rem;
	}
	.baking h2 {
		font-family: var(--sans);
		font-size: 0.8rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--muted);
		margin: 0 0 0.5rem;
		display: flex;
		justify-content: space-between;
		align-items: baseline;
	}
	.small-link {
		text-transform: none;
		letter-spacing: 0;
		font-size: 0.9rem;
	}
	.baking ul {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
		gap: 0.6rem;
	}
	.top {
		position: relative;
	}
	/* rechts neben „Filter“: Suchfeld (44 px) + Abstand */
	.ideas {
		position: absolute;
		top: calc(44px + 0.5rem);
		right: 0;
		display: flex;
		gap: 0.5rem;
	}
	/* gleiche Optik wie der Würfel-Knopf: zwei Ideen-Knöpfe nebeneinander */
	.reste {
		gap: 0.4rem;
		background: var(--accent-soft);
		border-color: var(--accent-soft);
		color: var(--accent);
		text-decoration: none;
	}
	.reste .short {
		display: none;
	}
	@media (max-width: 559px) {
		.reste .long {
			display: none;
		}
		.reste .short {
			display: inline;
		}
	}
	/* sehr schmale Handys: Platz für „Filter“ lassen */
	@media (max-width: 359px) {
		.ideas {
			gap: 0.35rem;
		}
		.ideas :global(.button),
		.ideas :global(button) {
			padding-inline: 0.65rem;
		}
	}
	.search {
		display: grid;
		gap: 0.5rem;
		margin-bottom: 1rem;
	}
	.filters summary {
		cursor: pointer;
		font-weight: 600;
		color: var(--muted);
		width: fit-content;
	}
	.count {
		display: inline-grid;
		place-items: center;
		min-width: 1.4rem;
		height: 1.4rem;
		margin-left: 0.4rem;
		padding: 0 0.35rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-contrast);
		font-size: 0.8rem;
	}
	.panel {
		display: grid;
		gap: 0.9rem;
		padding: 0.9rem;
		margin-top: 0.4rem;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.chips {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.chips + .chips {
		margin-top: 0.9rem;
	}
	.chips.free span {
		border-style: dashed;
	}
	.more {
		min-height: 36px;
		padding: 0 0.4rem;
		font-size: 0.9rem;
	}
	.chips legend {
		font-weight: 600;
		font-size: 0.95rem;
		margin-bottom: 0.4rem;
	}
	.chip input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
		min-height: 0;
	}
	.chip span {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-height: 36px;
		padding: 0.2rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		font-weight: 400;
		cursor: pointer;
		background: var(--bg);
	}
	.chip small {
		color: var(--muted);
	}
	.chip input:checked + span {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-contrast);
	}
	.chip input:checked + span small {
		color: inherit;
	}
	.chip input:focus-visible + span {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.selects {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 0.6rem;
	}
	.result {
		margin: 0 0 0.75rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
	}
	.origin {
		font-family: var(--serif);
		font-style: italic;
		color: var(--muted);
	}
	.empty {
		text-align: center;
		padding: 2rem 1rem;
	}
	.grid {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
		gap: 0.9rem;
	}
	/* unter der festen Kopfzeile landen */
	.grid > li {
		scroll-margin-top: 4.75rem;
	}
	/* rechts die Buchstabenleiste, sie ragt in den Seitenrand */
	.lettered {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.35rem;
		margin-right: -0.9rem;
	}
	.lettered .grid {
		grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
		align-content: start;
	}
	@media (min-width: 560px) {
		.lettered .grid {
			grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
		}
	}
	/* Handy quer: zu niedrig für 27 Buchstaben */
	@media (max-height: 479px) {
		.lettered {
			display: block;
			margin-right: 0;
		}
		.lettered > :global(.wrap) {
			display: none;
		}
	}
	.hit .tile {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.tile {
		display: flex;
		flex-direction: column;
		height: 100%;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		overflow: hidden;
		color: inherit;
		text-decoration: none;
	}
	.tile:hover {
		border-color: var(--accent);
	}
	.tile img,
	.placeholder {
		aspect-ratio: 4 / 3;
		width: 100%;
		object-fit: cover;
		background: var(--accent-soft);
	}
	.meta {
		display: grid;
		gap: 0.25rem;
		padding: 0.6rem 0.75rem 0.75rem;
		justify-items: start;
	}
	.meta strong {
		font-family: var(--serif);
		line-height: 1.25;
	}
</style>
