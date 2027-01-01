<script lang="ts">
	import { t, tagName, groupName, courseName, uiLang } from '#lib/i18n/t.ts';
	import { msg } from '#lib/i18n/messages.ts';
	import { tick } from 'svelte';
	import OriginalView from '#lib/components/OriginalView.svelte';
	import { parseQty, parseRange, qtyToInput } from '#lib/qty.ts';
	import { UNIT_CODES, unitLabel, type UnitCode } from '#lib/units.ts';
	import { COURSES, type Course } from '#lib/course.ts';
	import { canonicalTags, TAG_GROUPS } from '#lib/tags.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	// Formular startet bewusst mit dem geladenen Stand
	// svelte-ignore state_referenced_locally
	const r = data.recipe;
	const dishOnly = !r.photos.length && r.dish_photo_id != null;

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
	let prep = $state<string | number | null>(r.prep_min?.toString() ?? '');
	let cook = $state<string | number | null>(r.cook_min?.toString() ?? '');
	let rest = $state<string | number | null>(r.rest_min?.toString() ?? '');
	let est = $state<string | number | null>(r.est_min?.toString() ?? '');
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

	/** Neue Zutat direkt unter Zeile i (statt unten anfügen und hochschieben) */
	function insertIngredient(i: number) {
		const row = newIng();
		ingredients.splice(i + 1, 0, row);
		focus(`qty-${row.key}`);
	}

	function addStep(i = steps.length - 1) {
		const step = { key: nextKey++, text: '' };
		steps.splice(i + 1, 0, step);
		focus(`step-${step.key}`);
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

	// Zahlenfelder: vor dem ersten Ändern steht hier Text, danach liefert bind:value eine Zahl (leer: null)
	const int = (v: string | number | null) => (v === null || String(v).trim() === '' ? null : Math.round(Number(v)));

	function serialize(): string | null {
		const ings = ingredients.filter((i): i is IngRow => i.kind === 'ing');
		const bad = ings.find((i) => parseRange(i.qty).some(Number.isNaN));
		if (bad) {
			clientError = t('edit.badQty', bad.item || t('edit.ingredient'));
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
			est_min: int(est),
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

<svelte:head><title>{t('edit.titleTag', r.title)} · Rezeptkiste</title></svelte:head>

<div class={['page', { 'with-photos': r.photos.length > 0 || dishOnly }]}>
	{#if r.photos.length}
		<aside class={{ open: showPhotos }}>
			<div class="sticky">
				<h2>{t('recipe.original')}</h2>
				<OriginalView photos={r.photos} />
			</div>
		</aside>
	{:else if dishOnly}
		<!-- Kein Original (z. B. Link-Import): das übernommene Foto vom Gericht zeigen -->
		<aside class="dish">
			<div class="sticky">
				<h2>{t('edit.dishPhoto')}</h2>
				<img src="/foto/{r.dish_photo_id}/view" alt={t('recipe.dishAlt', r.title)} />
				{#if r.source_url}<p class="muted">{t('edit.dishFromWeb')}</p>{/if}
			</div>
		</aside>
	{/if}

	<form
		method="POST"
		onsubmit={(e) => {
			if (e.submitter?.hasAttribute('data-delete')) {
				if (!confirm(t('edit.deleteConfirm', title || t('recipe.recipe')))) e.preventDefault();
				return;
			}
			let json: string | null = null;
			try {
				json = serialize();
			} catch (err) {
				// Nie ohne Daten abschicken: die Seite lädt sonst neu, und alle Eingaben sind weg
				console.error(err);
				clientError = t('edit.saveFailed');
			}
			if (!json) return e.preventDefault();
			(e.currentTarget.elements.namedItem('data') as HTMLInputElement).value = json;
		}}
	>
		<input type="hidden" name="data" />
		<div class="head">
			<h1>{r.status === 'review' ? t('edit.review') : t('edit.edit')}</h1>
			{#if r.photos.length}
				<button type="button" class="small toggle" onclick={() => (showPhotos = !showPhotos)}>
					{showPhotos ? t('edit.hidePhoto') : t('edit.showOriginal')}
				</button>
			{/if}
		</div>

		{#if data.translated}
			<p class="muted">
				{t('edit.editingOriginal', r.original_lang)}
			</p>
		{/if}
		{#if data.hasImport}
			<!-- neuer Tab: sonst wären ungespeicherte Änderungen weg -->
			<p class="muted"><a href="/rezept/{r.id}/import" target="_blank" rel="noopener">{t('import.title')}</a></p>
		{/if}
		{#if r.status === 'review'}
			<p class="notice">{t('edit.reviewNotice', !!r.photos.length || !r.source_url)}</p>
		{/if}

		<fieldset class="card">
			<label>{t('edit.title')} <input bind:value={title} required maxlength="200" /></label>
			<label>{t('edit.description')} <textarea bind:value={description} rows="2"></textarea></label>
			<div class="cols">
				<label>{t('recipe.servings')} <input bind:value={servings} inputmode="decimal" /></label>
				<label>{t('edit.unit')} <input bind:value={servingsUnit} placeholder={t('edit.unitPlaceholder')} /></label>
			</div>
			<div class="cols three">
				<label>{t('edit.prepMin')} <input bind:value={prep} type="number" min="0" inputmode="numeric" /></label>
				<label>{t('edit.cookMin')} <input bind:value={cook} type="number" min="0" inputmode="numeric" /></label>
				<label>{t('edit.restMin')} <input bind:value={rest} type="number" min="0" inputmode="numeric" /></label>
			</div>
			{#if int(prep) === null || int(cook) === null}
				<label>{t('edit.estMin')} <input bind:value={est} type="number" min="0" inputmode="numeric" aria-describedby="est-hint" /></label>
				<p id="est-hint" class="muted est-hint">{t('edit.estHint')}</p>
			{/if}
			<div class="cols two">
				<label>{t('home.from')} <input bind:value={origin} list="origins" maxlength="100" placeholder={t('edit.originsPlaceholder')} /></label>
				<label>{t('edit.sourceShort')} <input bind:value={source} placeholder={t('edit.sourcesPlaceholder')} /></label>
			</div>
			<label>{t('new.link')} <input bind:value={sourceUrl} type="url" inputmode="url" placeholder="https://…" /></label>
			<datalist id="origins">{#each data.origins as o}<option value={o}></option>{/each}</datalist>
			<div class="cols two">
				<label>
					{t('home.course')}
					<select bind:value={course}>
						<option value="">{t('edit.courseOpen')}</option>
						{#each COURSES as c}<option value={c}>{courseName(c)}</option>{/each}
					</select>
				</label>
				<label>{t('edit.categories')} <input bind:value={tags} placeholder={t('edit.categoriesPlaceholder')} /></label>
			</div>
			<details class="vocab">
				<summary>{t('edit.chooseCategories')}</summary>
				{#each TAG_GROUPS as g (g.key)}
					<div class="vocab-group">
						<span class="muted">{groupName(g.key, g.label)}</span>
						<div class="vocab-chips">
							{#each Object.keys(g.tags) as tg (tg)}
								<button type="button" class="vchip" aria-pressed={chosen.has(tg.toLowerCase())} onclick={() => toggleTag(tg)}>{tagName(tg)}</button>
							{/each}
						</div>
					</div>
				{/each}
				<p class="muted vocab-hint">{t('edit.ownTags')}</p>
			</details>
		</fieldset>

		<fieldset class="card">
			<legend>{t('recipe.ingredients')}</legend>
			<ul class="ings">
				{#each ingredients as row, i (row.key)}
					{#if row.kind === 'group'}
						<li class="group-row">
							<input
								id="group-{row.key}"
								class="group-name"
								bind:value={row.name}
								placeholder={t('edit.groupPlaceholder')}
								aria-label={t('edit.group')}
							/>
							<button type="button" class="icon danger" onclick={() => ingredients.splice(i, 1)} aria-label={t('edit.removeGroup')}>✕</button>
						</li>
					{:else}
						{const ing = $derived(row)}
						<li>
							<div class="ing-grid">
								<input id="qty-{ing.key}" class="qty" bind:value={ing.qty} placeholder={t('edit.qty')} aria-label={t('edit.qty')} inputmode="decimal" />
								<select bind:value={ing.unit} aria-label={t('edit.unit')}>
									<option value="">–</option>
									{#each UNIT_CODES as u}<option value={u}>{unitLabel(u, 2) || t('edit.piece')}</option>{/each}
								</select>
								<input class="item" bind:value={ing.item} placeholder={t('edit.ingredient')} aria-label={t('edit.ingredient')} />
								{#if ing.showNote}
									<input id="note-{ing.key}" class="note" bind:value={ing.note} placeholder={t('edit.notePlaceholder')} aria-label={t('edit.note')} />
								{/if}
							</div>
							{#if ing.original}<small class="muted original">{t('edit.originalText', ing.original)}</small>{/if}
							<div class="row-foot">
								{#if !ing.showNote}
									<button type="button" class="link add-note" onclick={() => showNote(ing)}>+ {t('edit.note')}</button>
								{/if}
								{@render rowActions(i, t('edit.ingredient'))}
							</div>
						</li>
					{/if}
				{/each}
			</ul>
			{#snippet rowActions(i: number, what: string)}
				<div class="row-actions">
					<button type="button" class="icon" onclick={() => insertIngredient(i)} aria-label={t('edit.insertIngredient')} title={t('edit.insertIngredient')}>+</button>
					<button type="button" class="icon" onclick={() => move(ingredients, i, -1)} aria-label={t('edit.moveUp', what)} disabled={i === 0}>↑</button>
					<button type="button" class="icon" onclick={() => move(ingredients, i, 1)} aria-label={t('edit.moveDown', what)} disabled={i === ingredients.length - 1}>↓</button>
					<button type="button" class="icon danger" onclick={() => ingredients.splice(i, 1)} aria-label={t('edit.remove', what)}>✕</button>
				</div>
			{/snippet}
			<div class="add">
				<button type="button" onclick={addIngredient}>+ {t('edit.ingredient')}</button>
				<button type="button" onclick={addGroup}>+ {t('edit.group')}</button>
			</div>
		</fieldset>

		<fieldset class="card">
			<legend>{t('recipe.steps')}</legend>
			<ol class="steps">
				{#each steps as s, i (s.key)}
					<li>
						<textarea id="step-{s.key}" bind:value={s.text} rows="3" aria-label={t('timer.step', i + 1)}></textarea>
						<div class="row-actions">
							<button type="button" class="icon" onclick={() => addStep(i)} aria-label={t('edit.insertStep')} title={t('edit.insertStep')}>+</button>
							<button type="button" class="icon" onclick={() => move(steps, i, -1)} aria-label={t('edit.moveUp', t('edit.step'))} disabled={i === 0}>↑</button>
							<button type="button" class="icon" onclick={() => move(steps, i, 1)} aria-label={t('edit.moveDown', t('edit.step'))} disabled={i === steps.length - 1}>↓</button>
							<button type="button" class="icon danger" onclick={() => steps.splice(i, 1)} aria-label={t('edit.remove', t('edit.step'))}>✕</button>
						</div>
					</li>
				{/each}
			</ol>
			<button type="button" onclick={() => addStep()}>+ {t('edit.step')}</button>
		</fieldset>

		<fieldset class="card">
			<label>{t('recipe.notes')} <textarea bind:value={notes} rows="3"></textarea></label>
		</fieldset>

		{#if clientError || form?.error}<p class="error" role="alert">{clientError || msg(uiLang(), form?.error)}</p>{/if}

		<section class="delete">
			<div>
				<strong>{t('edit.deleteTitle')}</strong>
				<p class="muted">{t('edit.deleteHint')}</p>
			</div>
			<button class="danger" type="submit" formaction="/rezept/{r.id}?/delete" formnovalidate data-delete>{t('common.delete')}</button>
		</section>

		<div class="save">
			<a class="button" href="/rezept/{r.id}">{t('common.cancel')}</a>
			<button class="primary" type="submit">{t('common.save')}</button>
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
		/* Foto bleibt auf Bildschirmhöhe stehen, während rechts das Formular scrollt –
		   dafür muss die Spalte so hoch sein wie das Formular */
		.with-photos aside {
			align-self: stretch;
		}
		.sticky {
			position: sticky;
			top: 70px;
			height: calc(100vh - 80px);
			display: flex;
			flex-direction: column;
			overflow: auto;
		}
		.sticky h2 {
			flex: none;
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
	.dish img {
		display: block;
		width: 100%;
		max-height: 70vh;
		object-fit: contain;
		border-radius: var(--radius);
	}
	.dish p {
		margin: 0.5rem 0 0;
		font-size: 0.9rem;
	}
	@media (max-width: 899px) {
		aside.dish {
			display: block;
		}
		.dish img {
			max-height: 28vh;
			object-fit: cover;
		}
	}
	@media (min-width: 900px) {
		.dish .sticky {
			height: auto;
		}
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
	.est-hint {
		margin: 0;
		font-size: 0.9rem;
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
