<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Dice from '#lib/components/Dice.svelte';
	import Placeholder from '#lib/components/Placeholder.svelte';
	import { COURSE_LABEL } from '#lib/course.ts';
	import { page } from '$app/state';
	import { rememberList } from '#lib/browse.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const STATUS = { processing: 'wird erkannt', review: 'zu prüfen', error: 'Fehler', ready: '' } as const;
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
			data.recipes.filter((r) => r.status === 'ready' || r.status === 'review'),
			page.url.pathname + page.url.search
		);
	});

	$effect(() => {
		if (!pending) return;
		const t = setInterval(() => invalidateAll(), 4000);
		return () => clearInterval(t);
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
		placeholder="Suchen: Titel, Zutat, Kategorie …"
		aria-label="Rezepte durchsuchen"
		oninput={onSearchInput}
	/>

	<details class="filters" bind:open={filtersOpen}>
		<summary>
			Filter{#if active}<span class="count">{active}</span>{/if}
		</summary>
		<div class="panel">
			<fieldset class="chips">
				<legend>Gang</legend>
				{#each data.options.courses as c (c.key)}
					<label class="chip">
						<input type="checkbox" name="gang" value={c.key} checked={f.courses.includes(c.key)} />
						<span>{COURSE_LABEL[c.key]} <small>{c.n}</small></span>
					</label>
				{/each}
				{#if data.options.quick}
					<label class="chip">
						<input type="checkbox" name="schnell" value="1" checked={f.quick} />
						<span>schnell (bis 30 Min.) <small>{data.options.quick}</small></span>
					</label>
				{/if}
			</fieldset>
			{#each data.options.groups as g (g.key)}
				{@const selected = (key: string) => f.tags.some((x) => x.toLowerCase() === key.toLowerCase())}
				{@const open = expanded[g.key] || g.tags.length <= MAX_CHIPS + 2}
				{@const shown = open ? g.tags : g.tags.filter((t, i) => i < MAX_CHIPS || selected(t.key))}
				<fieldset class="chips" class:free={g.key === 'weitere'}>
					<legend>{g.label}</legend>
					{#each shown as t (t.key)}
						<label class="chip">
							<input type="checkbox" name="tag" value={t.key} checked={selected(t.key)} />
							<span>{t.key} <small>{t.n}</small></span>
						</label>
					{/each}
					{#if g.tags.length > shown.length || (open && g.tags.length > MAX_CHIPS + 2)}
						<button type="button" class="link more" onclick={() => (expanded[g.key] = !expanded[g.key])}>
							{open ? 'weniger' : `+ ${g.tags.length - shown.length} mehr`}
						</button>
					{/if}
				</fieldset>
			{/each}
			<div class="selects">
				<label>
					Rezept von
					<select name="von" value={f.origin}>
						<option value="">alle</option>
						{#each data.options.origins as o}<option value={o}>{o}</option>{/each}
						{#if f.origin && !data.options.origins.includes(f.origin)}<option value={f.origin}>{f.origin}</option>{/if}
					</select>
				</label>
				<label>
					Erfasst von
					<select name="erfasst" value={f.creator}>
						<option value="">alle</option>
						{#each data.options.creators as c}<option value={c}>{c}</option>{/each}
						{#if f.creator && !data.options.creators.includes(f.creator)}<option value={f.creator}>{f.creator}</option>{/if}
					</select>
				</label>
				<label>
					Status
					<select name="status" value={f.status ?? ''}>
						<option value="">alle</option>
						<option value="offen">noch zu prüfen</option>
					</select>
				</label>
				<label>
					Sortierung
					<select name="sort" value={f.sort === 'neu' ? 'neu' : ''}>
						<option value="">A–Z</option>
						<option value="neu">Neueste zuerst</option>
					</select>
				</label>
			</div>
		</div>
	</details>
</form>
{#if data.recipes.length || filtered}
	<!-- außerhalb des Suchformulars, sonst löst der Dialog dessen onchange aus -->
	<div class="ideas">
		<Dice />
		<a href="/reste" class="button reste" aria-label="Restekiste: Was ist noch da?">
			<span aria-hidden="true">🥕</span>
			<span class="long">Restekiste</span><span class="short">Reste</span>
		</a>
	</div>
{/if}
</div>

{#if filtered}
	<p class="result muted">
		{data.recipes.length} {data.recipes.length === 1 ? 'Rezept' : 'Rezepte'}
		<a href="/">Suche und Filter zurücksetzen</a>
	</p>
{/if}

{#if data.recipes.length === 0}
	<div class="empty card">
		{#if filtered}
			<p>Keine passenden Rezepte gefunden.</p>
			<p class="muted">Anderer Suchbegriff oder weniger Filter? Oben „Suche und Filter zurücksetzen“.</p>
		{:else}
			<h2>Die Kiste ist noch leer</h2>
			<p class="muted">Fotografiere ein Rezept aus einem Kochbuch oder von einer Karteikarte – den Rest erledigt die Erkennung.</p>
			<a class="button primary" href="/neu">Erstes Rezept erfassen</a>
		{/if}
	</div>
{:else}
	<ul class="grid">
		{#each data.recipes as r (r.id)}
			<li>
				<a href={r.status === 'review' ? `/rezept/${r.id}/bearbeiten` : `/rezept/${r.id}`} class="tile">
					{#if r.thumb_photo_id}
						<img src="/foto/{r.thumb_photo_id}/thumb" alt="" loading="lazy" />
					{:else}
						<div class="placeholder"><Placeholder course={r.course} /></div>
					{/if}
					<div class="meta">
						<strong>{r.title}</strong>
						{#if r.origin}<small class="origin">von {r.origin}</small>{/if}
						{#if r.status !== 'ready'}
							<span class="badge {r.status}">{STATUS[r.status]}</span>
						{/if}
						{#if r.tags}<small class="muted">{r.tags}</small>{/if}
					</div>
				</a>
			</li>
		{/each}
	</ul>
{/if}

<style>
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
