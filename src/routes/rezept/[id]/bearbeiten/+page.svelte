<script lang="ts">
	import { tick } from 'svelte';
	import Photos from '#lib/components/Photos.svelte';
	import { parseQty, parseRange, qtyToInput } from '#lib/qty.ts';
	import { UNIT_CODES, unitLabel, type UnitCode } from '#lib/units.ts';
	import { COURSES, COURSE_LABEL, type Course } from '#lib/course.ts';
	import { canonicalTags, TAG_GROUPS } from '#lib/tags.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	// Formular startet bewusst mit dem geladenen Stand
	// svelte-ignore state_referenced_locally
	const r = data.recipe;

	interface IngRow {
		kind: 'ing';
		key: number;
		qty: string; // auch Spannen wie "2–3"
		unit: UnitCode | '';
		item: string;
		note: string;
		showNote: boolean;
		original: string;
	}
	// Zwischenüberschrift („Für den Teig“) – gilt für alle Zutaten darunter bis zur nächsten
	interface GroupRow {
		kind: 'group';
		key: number;
		name: string;
	}
	type Row = IngRow | GroupRow;
	let nextKey = 0;

	function initialRows(): Row[] {
		const rows: Row[] = [];
		let current = '';
		for (const i of r.ingredients) {
			const g = i.group ?? '';
			if (g !== current) rows.push({ kind: 'group', key: nextKey++, name: g });
			current = g;
			rows.push({
				kind: 'ing',
				key: nextKey++,
				qty: qtyToInput(i.qty) + (i.qty_max !== null ? `–${qtyToInput(i.qty_max)}` : ''),
				unit: i.unit ?? '',
				item: i.item,
				note: i.note ?? '',
				showNote: !!i.note,
				original: i.original
			});
		}
		return rows;
	}

	let title = $state(r.title);
	let description = $state(r.description ?? '');
	let servings = $state(qtyToInput(r.servings_qty));
	let servingsUnit = $state(r.servings_unit ?? '');
	let prep = $state(r.prep_min?.toString() ?? '');
	let cook = $state(r.cook_min?.toString() ?? '');
	let rest = $state(r.rest_min?.toString() ?? '');
	let source = $state(r.source_text ?? '');
	let origin = $state(r.origin ?? '');
	let sourceUrl = $state(r.source_url ?? '');
	let notes = $state(r.notes ?? '');
	let tags = $state(r.tags.join(', '));
	let tagList = $derived(tags.split(',').map((t) => t.trim()).filter(Boolean));
	let chosen = $derived(new Set(canonicalTags(tagList).map((t) => t.toLowerCase())));
	function toggleTag(t: string) {
		const has = chosen.has(t.toLowerCase());
		const next = has ? canonicalTags(tagList).filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...tagList, t];
		tags = next.join(', ');
	}
	let course = $state<Course | ''>(r.course ?? '');
	let ingredients = $state<Row[]>(initialRows());
	let steps = $state(r.steps.map((s) => ({ key: nextKey++, text: s.text })));
	let showPhotos = $state(false);
	let clientError = $state('');

	const newIng = (): IngRow => ({ kind: 'ing', key: nextKey++, qty: '', unit: '', item: '', note: '', showNote: false, original: '' });

	async function focus(id: string) {
		await tick();
		document.getElementById(id)?.focus();
	}

	function addIngredient() {
		const row = newIng();
		ingredients.push(row);
		focus(`qty-${row.key}`);
	}

	function addGroup() {
		const head: GroupRow = { kind: 'group', key: nextKey++, name: '' };
		ingredients.push(head, newIng());
		focus(`group-${head.key}`);
	}

	function showNote(ing: IngRow) {
		ing.showNote = true;
		focus(`note-${ing.key}`);
	}

	function move<T>(list: T[], i: number, dir: -1 | 1) {
		const j = i + dir;
		if (j < 0 || j >= list.length) return;
		[list[i], list[j]] = [list[j], list[i]];
	}

	const int = (s: string) => (s.trim() ? Math.round(Number(s)) : null);

	function serialize(): string | null {
		const ings = ingredients.filter((i): i is IngRow => i.kind === 'ing');
		const bad = ings.find((i) => parseRange(i.qty).some(Number.isNaN));
		if (bad) {
			clientError = `Menge bei „${bad.item || 'Zutat'}“ nicht lesbar (Beispiele: 250, 1,5, ½, 1/2, 2–3).`;
			return null;
		}
		clientError = '';
		let group = '';
		const groupOf = new Map<number, string>();
		for (const row of ingredients) {
			if (row.kind === 'group') group = row.name.trim();
			else groupOf.set(row.key, group);
		}
		return JSON.stringify({
			title,
			description: description || null,
			servings_qty: parseQty(servings),
			servings_unit: servingsUnit || null,
			prep_min: int(prep),
			cook_min: int(cook),
			rest_min: int(rest),
			source_text: source || null,
			origin: origin.trim() || null,
			source_url: sourceUrl.trim() || null,
			notes: notes || null,
			course: course || null,
			tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
			ingredients: ings.map((i) => ({
				group: groupOf.get(i.key) || null,
				qty: parseRange(i.qty)[0],
				qty_max: parseRange(i.qty)[1],
				unit: i.unit || null,
				item: i.item.trim(),
				note: i.note.trim() || null,
				original: i.original || [i.qty, i.unit ? unitLabel(i.unit, 2) : '', i.item].filter(Boolean).join(' ')
			})),
			steps: steps.map((s) => ({ text: s.text.trim() }))
		});
	}
</script>

<svelte:head><title>Bearbeiten: {r.title} · Rezeptkiste</title></svelte:head>

<div class="page" class:with-photos={r.photos.length > 0}>
	{#if r.photos.length}
		<aside class:open={showPhotos}>
			<div class="sticky">
				<h2>Original</h2>
				<Photos photos={r.photos} size="view" />
			</div>
		</aside>
	{/if}

	<form
		method="POST"
		onsubmit={(e) => {
			if (e.submitter?.hasAttribute('data-delete')) {
				if (!confirm(`„${title || 'Rezept'}“ wirklich löschen?`)) e.preventDefault();
				return;
			}
			const json = serialize();
			if (!json) return e.preventDefault();
			(e.currentTarget.elements.namedItem('data') as HTMLInputElement).value = json;
		}}
	>
		<input type="hidden" name="data" />
		<div class="head">
			<h1>{r.status === 'review' ? 'Rezept prüfen' : 'Rezept bearbeiten'}</h1>
			{#if r.photos.length}
				<button type="button" class="small toggle" onclick={() => (showPhotos = !showPhotos)}>
					{showPhotos ? 'Foto ausblenden' : 'Original anzeigen'}
				</button>
			{/if}
		</div>

		{#if r.status === 'review'}
			<p class="notice">Bitte mit dem Original vergleichen und Fehler korrigieren. Mit „Speichern“ gilt das Rezept als geprüft.</p>
		{/if}

		<fieldset class="card">
			<label>Titel <input bind:value={title} required maxlength="200" /></label>
			<label>Beschreibung <textarea bind:value={description} rows="2"></textarea></label>
			<div class="cols">
				<label>Portionen <input bind:value={servings} inputmode="decimal" /></label>
				<label>Einheit <input bind:value={servingsUnit} placeholder="Personen, Stück, Blech …" /></label>
			</div>
			<div class="cols three">
				<label>Vorbereitung (Min.) <input bind:value={prep} type="number" min="0" inputmode="numeric" /></label>
				<label>Garen (Min.) <input bind:value={cook} type="number" min="0" inputmode="numeric" /></label>
				<label>Ruhen (Min.) <input bind:value={rest} type="number" min="0" inputmode="numeric" /></label>
			</div>
			<div class="cols two">
				<label>Rezept von <input bind:value={origin} list="origins" maxlength="100" placeholder="Oma Hilde, Tante Erna …" /></label>
				<label>Quelle <input bind:value={source} placeholder="Kochbuch, Seite, Zeitschrift …" /></label>
			</div>
			<label>Link zum Rezept <input bind:value={sourceUrl} type="url" inputmode="url" placeholder="https://…" /></label>
			<datalist id="origins">{#each data.origins as o}<option value={o}></option>{/each}</datalist>
			<div class="cols two">
				<label>
					Gang
					<select bind:value={course}>
						<option value="">– offen –</option>
						{#each COURSES as c}<option value={c}>{COURSE_LABEL[c]}</option>{/each}
					</select>
				</label>
				<label>Kategorien <input bind:value={tags} placeholder="z. B. vegetarisch, Kartoffeln, Auflauf" /></label>
			</div>
			<details class="vocab">
				<summary>Kategorien aus der Liste wählen</summary>
				{#each TAG_GROUPS as g (g.key)}
					<div class="vocab-group">
						<span class="muted">{g.label}</span>
						<div class="vocab-chips">
							{#each Object.keys(g.tags) as t (t)}
								<button type="button" class="vchip" aria-pressed={chosen.has(t.toLowerCase())} onclick={() => toggleTag(t)}>{t}</button>
							{/each}
						</div>
					</div>
				{/each}
				<p class="muted vocab-hint">Eigene Schlagwörter einfach oben ins Feld schreiben, mit Komma getrennt.</p>
			</details>
		</fieldset>

		<fieldset class="card">
			<legend>Zutaten</legend>
			<ul class="ings">
				{#each ingredients as row, i (row.key)}
					{#if row.kind === 'group'}
						<li class="group-row">
							<input
								id="group-{row.key}"
								class="group-name"
								bind:value={row.name}
								placeholder="Zwischenüberschrift, z. B. Für den Teig"
								aria-label="Zwischenüberschrift"
							/>
							<button type="button" class="icon danger" onclick={() => ingredients.splice(i, 1)} aria-label="Zwischenüberschrift entfernen">✕</button>
						</li>
					{:else}
						{@const ing = row}
						<li>
							<div class="ing-grid">
								<input id="qty-{ing.key}" class="qty" bind:value={ing.qty} placeholder="Menge" aria-label="Menge" inputmode="decimal" />
								<select bind:value={ing.unit} aria-label="Einheit">
									<option value="">–</option>
									{#each UNIT_CODES as u}<option value={u}>{unitLabel(u, 2) || 'Stück'}</option>{/each}
								</select>
								<input class="item" bind:value={ing.item} placeholder="Zutat" aria-label="Zutat" />
								{#if ing.showNote}
									<input id="note-{ing.key}" class="note" bind:value={ing.note} placeholder="Zusatz, z. B. fein gehackt" aria-label="Zusatz" />
								{/if}
							</div>
							{#if ing.original}<small class="muted original">Original: {ing.original}</small>{/if}
							<div class="row-foot">
								{#if !ing.showNote}
									<button type="button" class="link add-note" onclick={() => showNote(ing)}>+ Zusatz</button>
								{/if}
								{@render rowActions(i, 'Zutat')}
							</div>
						</li>
					{/if}
				{/each}
			</ul>
			{#snippet rowActions(i: number, what: string)}
				<div class="row-actions">
					<button type="button" class="icon" onclick={() => move(ingredients, i, -1)} aria-label="{what} nach oben" disabled={i === 0}>↑</button>
					<button type="button" class="icon" onclick={() => move(ingredients, i, 1)} aria-label="{what} nach unten" disabled={i === ingredients.length - 1}>↓</button>
					<button type="button" class="icon danger" onclick={() => ingredients.splice(i, 1)} aria-label="{what} entfernen">✕</button>
				</div>
			{/snippet}
			<div class="add">
				<button type="button" onclick={addIngredient}>+ Zutat</button>
				<button type="button" onclick={addGroup}>+ Zwischenüberschrift</button>
			</div>
		</fieldset>

		<fieldset class="card">
			<legend>Zubereitung</legend>
			<ol class="steps">
				{#each steps as s, i (s.key)}
					<li>
						<textarea bind:value={s.text} rows="3" aria-label="Schritt {i + 1}"></textarea>
						<div class="row-actions">
							<button type="button" class="icon" onclick={() => move(steps, i, -1)} aria-label="Schritt nach oben" disabled={i === 0}>↑</button>
							<button type="button" class="icon" onclick={() => move(steps, i, 1)} aria-label="Schritt nach unten" disabled={i === steps.length - 1}>↓</button>
							<button type="button" class="icon danger" onclick={() => steps.splice(i, 1)} aria-label="Schritt entfernen">✕</button>
						</div>
					</li>
				{/each}
			</ol>
			<button type="button" onclick={() => steps.push({ key: nextKey++, text: '' })}>+ Schritt</button>
		</fieldset>

		<fieldset class="card">
			<label>Anmerkungen <textarea bind:value={notes} rows="3"></textarea></label>
		</fieldset>

		{#if clientError || form?.error}<p class="error" role="alert">{clientError || form?.error}</p>{/if}

		<section class="delete">
			<div>
				<strong>Rezept löschen</strong>
				<p class="muted">Das Rezept verschwindet aus der Kiste. Die Originalfotos bleiben gespeichert.</p>
			</div>
			<button class="danger" type="submit" formaction="/rezept/{r.id}?/delete" formnovalidate data-delete>Löschen</button>
		</section>

		<div class="save">
			<a class="button" href="/rezept/{r.id}">Abbrechen</a>
			<button class="primary" type="submit">Speichern</button>
		</div>
	</form>
</div>

<style>
	.page {
		display: grid;
		gap: 1.25rem;
	}
	@media (min-width: 900px) {
		.with-photos {
			grid-template-columns: minmax(300px, 1fr) 1.3fr;
			align-items: start;
		}
		.sticky {
			position: sticky;
			top: 70px;
			max-height: calc(100vh - 80px);
			overflow: auto;
		}
		.toggle {
			display: none !important;
		}
	}
	@media (max-width: 899px) {
		aside:not(.open) {
			display: none;
		}
		aside {
			order: 0;
		}
	}
	aside h2 {
		margin-top: 0;
	}
	form {
		display: grid;
		gap: 1rem;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
	}
	h1 {
		margin: 0;
	}
	fieldset {
		display: grid;
		gap: 0.8rem;
		margin: 0;
	}
	legend {
		font-family: var(--serif);
		font-weight: 700;
		font-size: 1.2rem;
		padding: 0 0.3rem;
	}
	.vocab {
		margin-top: 0.5rem;
	}
	.vocab-group {
		display: grid;
		gap: 0.3rem;
		margin: 0.6rem 0;
	}
	.vocab-group > span {
		font-size: 0.85rem;
		font-weight: 600;
	}
	.vocab-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.vocab-hint {
		font-size: 0.85rem;
	}
	.vchip {
		min-height: 36px;
		padding: 0.25rem 0.7rem;
		border-radius: 999px;
		font-weight: 500;
		font-size: 0.9rem;
	}
	.vchip[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}
	.cols {
		display: grid;
		grid-template-columns: 1fr 2fr;
		gap: 0.6rem;
	}
	.cols.two {
		grid-template-columns: 1fr 1fr;
	}
	@media (max-width: 480px) {
		.cols.two {
			grid-template-columns: 1fr;
		}
	}
	.cols.three {
		grid-template-columns: repeat(3, 1fr);
	}
	.cols.three label {
		font-size: 0.85rem;
	}
	.ings,
	.steps {
		margin: 0;
		display: grid;
		gap: 0.8rem;
	}
	.ings {
		list-style: none;
		padding: 0;
	}
	.ings li {
		display: grid;
		gap: 0.3rem;
		padding-bottom: 0.6rem;
		border-bottom: 1px dashed var(--border);
	}
	.ing-grid {
		display: grid;
		grid-template-columns: 5rem 1fr;
		gap: 0.4rem;
	}
	/* Handy: Menge + Einheit, darunter die Zutat über die volle Breite */
	.ing-grid .item,
	.ing-grid .note {
		grid-column: 1 / -1;
	}
	@media (min-width: 640px) {
		.ing-grid {
			grid-template-columns: 5.5rem 8rem 1fr;
		}
		.ing-grid .item {
			grid-column: auto;
		}
	}
	.row-foot {
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}
	.row-foot .row-actions {
		margin-left: auto;
	}
	.original {
		font-size: 0.8rem;
	}
	.add-note {
		color: var(--accent);
		min-height: 44px;
		white-space: nowrap;
	}
	.ings li.group-row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding-top: 0.4rem;
	}
	.group-name {
		flex: 1;
		min-width: 0;
		font-family: var(--serif);
		font-weight: 700;
		font-size: 1.05rem;
		background: transparent;
		border-style: dashed;
	}
	.add {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.steps {
		padding-left: 1.4rem;
	}
	.steps li {
		display: grid;
		gap: 0.3rem;
	}
	.row-actions {
		display: flex;
		gap: 0.25rem;
		justify-content: flex-end;
		flex-shrink: 0;
	}
	.icon {
		width: 44px;
		min-height: 44px;
		padding: 0;
		font-size: 1.1rem;
	}
	.icon:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.delete {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin-top: 1.5rem;
		padding: 1rem 1.25rem;
		border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--border));
		border-radius: var(--radius);
	}
	.delete p {
		margin: 0.2rem 0 0;
		font-size: 0.9rem;
	}
	.delete button {
		border-color: color-mix(in srgb, var(--danger) 50%, var(--border));
	}
	.save {
		position: sticky;
		bottom: 0;
		display: flex;
		justify-content: flex-end;
		gap: 0.6rem;
		padding: 0.75rem 0;
		background: var(--bg);
	}
</style>
