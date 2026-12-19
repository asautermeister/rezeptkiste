<script lang="ts">
	import { enhance } from '$app/forms';
	import { afterNavigate, goto, invalidateAll, onNavigate } from '$app/navigation';
	import { untrack } from 'svelte';
	import { isEditable, listUrl, neighborsFromList, setSwipeDirection, type Neighbor } from '#lib/browse.ts';
	import { findDurations } from '#lib/duration.ts';
	import { fetchPdf, shareOrDownload } from '#lib/pdf-share.ts';
	import { COURSE_LABEL } from '#lib/course.ts';
	import { TAG_GROUPS, tagGroup } from '#lib/tags.ts';
	import { formatClock, isRinging, remaining, startTimer, stopTimer, timerFor } from '#lib/timers.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';
	import Photos from '#lib/components/Photos.svelte';
	import { formatQty, toMetric, unitLabel, type UnitSystem } from '#lib/units.ts';
	import type { Snapshot } from '@sveltejs/kit';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let dishBusy = $state(false);

	const dishEnhance: Parameters<typeof enhance>[1] = () => {
		dishBusy = true;
		return async ({ update }) => {
			await update({ reset: true });
			dishBusy = false;
		};
	};
	let r = $derived(data.recipe);

	let servings = $state<number | null>(null);
	let system = $state<UnitSystem>('original');
	let factor = $derived(r.servings_qty && servings ? servings / r.servings_qty : 1);

	$effect(() => {
		if (r.status !== 'processing') return;
		const t = setInterval(() => invalidateAll(), 3000);
		return () => clearInterval(t);
	});

	function display(qty: number | null, unit: (typeof r.ingredients)[number]['unit']) {
		const scaled = qty === null ? null : qty * factor;
		return system === 'metric' ? toMetric(scaled, unit) : { qty: scaled, unit };
	}

	// --- Teilen / PDF: aktuelle Portionen und Einheiten wandern mit
	let pdfHref = $derived.by(() => {
		const q = new URLSearchParams();
		if (servings && servings !== r.servings_qty) q.set('portionen', String(servings));
		if (system === 'metric') q.set('einheiten', 'metrisch');
		const qs = q.toString();
		return `/rezept/${r.id}/pdf${qs ? `?${qs}` : ''}`;
	});
	let shareBusy = $state(false);
	let shareError = $state('');
	async function sharePdf() {
		shareBusy = true;
		shareError = '';
		try {
			await shareOrDownload(await fetchPdf(pdfHref, r.title), r.title);
		} catch {
			shareError = 'Das PDF konnte nicht erstellt werden.';
		} finally {
			shareBusy = false;
		}
	}

	function host(url: string) {
		try {
			return new URL(url).hostname.replace(/^www\./, '');
		} catch {
			return url;
		}
	}

	function minutes(m: number | null) {
		if (!m) return null;
		return m >= 60 ? `${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ''}` : `${m} Min.`;
	}

	// --- Zurück zur Übersicht. Kam man aus der Liste, geht es per Verlauf zurück (dann stimmt auch die
	// Scrollposition) – auch nach mehrmaligem Blättern. Sonst per Link auf die gemerkte Liste.
	let backHref = $state('/');
	let depth = $state<number | null>(null);
	afterNavigate(({ from, type }) => {
		backHref = listUrl();
		if (from?.route.id === '/' && type !== 'popstate') depth = 1;
		else if (from?.route.id === '/rezept/[id]' && depth !== null) depth += type === 'popstate' ? -1 : 1;
		else if (from?.route.id !== '/rezept/[id]') depth = null;
		if (depth !== null && depth < 1) depth = null;
	});
	function back(e: MouseEvent) {
		if (depth === null || e.metaKey || e.ctrlKey || e.shiftKey) return;
		e.preventDefault();
		history.go(-depth);
	}

	// Kategorien in der Reihenfolge der Gruppen, freie Schlagwörter zuletzt
	const GROUP_ORDER = [...TAG_GROUPS.map((g) => g.key), null];
	let sortedTags = $derived(r.tags.toSorted((a, b) => GROUP_ORDER.indexOf(tagGroup(a)) - GROUP_ORDER.indexOf(tagGroup(b))));

	// --- Timer an Schritten mit Zeitangabe – nur eingeblendet, wenn oben eingeschaltet (gemerkt)
	let stepDurations = $derived(r.steps.map((s) => findDurations(s.text)));
	let hasDurations = $derived(stepDurations.some((d) => d.length));
	let showTimers = $state(false);
	$effect(() => {
		try {
			showTimers = localStorage.getItem('rk-timer-an') === '1';
		} catch {
			/* egal */
		}
	});
	function toggleTimers() {
		showTimers = !showTimers;
		try {
			localStorage.setItem('rk-timer-an', showTimers ? '1' : '0');
		} catch {
			/* egal */
		}
	}

	// Kochmodus: erledigte Schritte abhaken, Bildschirm anlassen
	let done = $state<boolean[]>([]);
	let wakeSupported = $state(false);
	let awake = $state(false);
	let lock: WakeLockSentinel | null = null;

	async function requestLock() {
		try {
			lock = await navigator.wakeLock.request('screen');
			lock.addEventListener('release', () => {
				lock = null;
			});
		} catch {
			awake = false;
		}
	}

	async function toggleAwake() {
		awake = !awake;
		if (awake) await requestLock();
		else await lock?.release();
	}

	$effect(() => {
		wakeSupported = 'wakeLock' in navigator;
		// Der Browser gibt die Sperre beim Wechsel in den Hintergrund frei – beim Zurückkommen neu anfordern
		const onVisible = () => document.visibilityState === 'visible' && awake && !lock && requestLock();
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			document.removeEventListener('visibilitychange', onVisible);
			lock?.release();
		};
	});

	// --- Blättern: Wischen (Handy) und Pfeiltasten (Rechner)
	let fromList = $state<{ prev: Neighbor | null; next: Neighbor | null } | null>(null);
	$effect(() => {
		fromList = neighborsFromList(r.id);
	});
	// Zurück aus der PDF-Ansicht (oder Browser-Zurück): Portionen, Einheiten und Haken wiederherstellen
	export const snapshot: Snapshot<{ id: number; servings: number | null; system: UnitSystem; done: boolean[] }> = {
		capture: () => ({ id: r.id, servings, system, done: [...done] }),
		restore: (v) => {
			if (v.id !== r.id) return;
			servings = v.servings;
			system = v.system;
			done = v.done;
		}
	};

	// Beim Blättern bleibt die Seite dieselbe – Portionen und abgehakte Schritte gehören aber zum Rezept
	$effect(() => {
		void r.id;
		untrack(() => {
			servings = null;
			done = [];
		});
	});
	let prev = $derived(fromList ? fromList.prev : data.prev);
	let next = $derived(fromList ? fromList.next : data.next);

	let dragX = $state(0);
	let dragging = $state(false);

	function browse(dir: 'next' | 'prev') {
		const target = dir === 'next' ? next : prev;
		if (!target) return false;
		setSwipeDirection(dir);
		goto(`/rezept/${target.id}`);
		return true;
	}

	// Seitenwechsel als Schiebe-Animation (View Transitions, wo der Browser sie kann)
	onNavigate((nav) => {
		const dir = document.documentElement.dataset.swipe;
		if (!dir) return;
		if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
			nav.complete.finally(() => setSwipeDirection(null));
			return;
		}
		return new Promise<void>((resolve) => {
			const t = document.startViewTransition(async () => {
				resolve();
				await nav.complete;
				dragX = 0;
			});
			// Abbruch (z. B. Fenstergröße ändert sich) ist harmlos – Navigation läuft trotzdem
			t.ready.catch(() => {});
			t.finished.catch(() => {}).finally(() => setSwipeDirection(null));
		});
	});

	function onKey(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || isEditable(e.target)) return;
		if (document.querySelector('dialog[open]')) return;
		if (browse(e.key === 'ArrowRight' ? 'next' : 'prev')) e.preventDefault();
	}

	let start: { x: number; y: number; t: number } | null = null;
	let axis: 'x' | 'y' | null = null;

	function onTouchStart(e: TouchEvent) {
		// nicht bei Zwei-Finger-Zoom, in Eingabefeldern oder wenn die Seite hineingezoomt ist
		if (e.touches.length !== 1 || isEditable(e.target) || (visualViewport && visualViewport.scale > 1.05)) {
			start = null;
			return;
		}
		start = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
		axis = null;
	}

	function onTouchMove(e: TouchEvent) {
		if (!start) return;
		const dx = e.touches[0].clientX - start.x;
		const dy = e.touches[0].clientY - start.y;
		if (!axis && Math.hypot(dx, dy) > 12) axis = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y';
		if (axis !== 'x') return;
		dragging = true;
		// am Ende der Liste nur leicht nachgeben
		const blocked = (dx < 0 && !next) || (dx > 0 && !prev);
		dragX = dx * (blocked ? 0.15 : 0.6);
	}

	function onTouchEnd(e: TouchEvent) {
		if (!start) return;
		const dx = e.changedTouches[0].clientX - start.x;
		const fast = Date.now() - start.t < 300 && Math.abs(dx) > 40;
		const wasX = axis === 'x';
		start = null;
		axis = null;
		dragging = false;
		if (wasX && (Math.abs(dx) > 80 || fast) && browse(dx < 0 ? 'next' : 'prev')) return;
		dragX = 0;
	}

	let groups = $derived.by(() => {
		const out: { name: string | null; items: typeof r.ingredients }[] = [];
		for (const ing of r.ingredients) {
			const last = out.at(-1);
			if (last && last.name === (ing.group ?? null)) last.items.push(ing);
			else out.push({ name: ing.group ?? null, items: [ing] });
		}
		return out;
	});
</script>

<svelte:head><title>{r.title || 'Rezept'} · Rezeptkiste</title></svelte:head>
<svelte:window onkeydown={onKey} />

<a class="back" href={backHref} onclick={back}><Icon name="chevron-left" size={20} />Alle Rezepte</a>

<!-- svelte-ignore a11y_no_static_element_interactions (Wischen ist nur eine Abkürzung – sonst Pfeiltasten oder die Links unten) -->
<div
	class="pane"
	class:dragging
	style:transform={dragX ? `translateX(${dragX}px)` : null}
	ontouchstart={onTouchStart}
	ontouchmove={onTouchMove}
	ontouchend={onTouchEnd}
	ontouchcancel={onTouchEnd}
>
{#if r.status === 'processing'}
	<div class="card center">
		<div class="spinner" aria-hidden="true"></div>
		<h2>{r.source_url && !r.photos.length ? 'Rezept wird übernommen …' : 'Rezept wird erkannt …'}</h2>
		{#if r.source_url}<p class="muted">von <a href={r.source_url} target="_blank" rel="noopener noreferrer">{host(r.source_url)}</a></p>{/if}
		<p class="muted">Das dauert meist unter einer Minute. Du kannst die Seite verlassen – das Rezept erscheint dann in der Liste.</p>
		<Photos photos={r.photos} />
	</div>
{:else if r.status === 'error'}
	<div class="card stack">
		<h2>Das hat nicht geklappt</h2>
		<p class="error">{r.error}</p>
		{#if r.photos.length}<Photos photos={r.photos} />{/if}
		{#if !r.photos.length && r.source_url}
			<div class="paste stack">
				<h3>Rezepttext selbst einfügen</h3>
				<p class="muted">
					<a href={r.source_url} target="_blank" rel="noopener noreferrer">Seite öffnen</a>, Zutaten und Zubereitung
					markieren, kopieren und hier einfügen. Der Link bleibt als Quelle erhalten.
				</p>
				<form method="POST" action="?/paste" class="stack">
					<label>
						Rezepttext
						<textarea name="text" rows="8" placeholder="Zutaten … Zubereitung …" value={form?.pasted ?? ''}></textarea>
					</label>
					{#if form?.pasteError}<p class="error" role="alert">{form.pasteError}</p>{/if}
					<button class="primary">Rezept aus Text übernehmen</button>
				</form>
			</div>
		{/if}
		<div class="buttons">
			{#if data.canRetry}
				<form method="POST" action="?/retry"><button class:primary={!!r.photos.length || !r.source_url}>Erneut versuchen</button></form>
			{/if}
			<a class="button" href="/rezept/{r.id}/bearbeiten">Von Hand eintragen</a>
			<form method="POST" action="?/delete" class="push" onsubmit={(e) => !confirm('Wirklich löschen?') && e.preventDefault()}>
				<button class="danger">Löschen</button>
			</form>
		</div>
	</div>
{:else}
	{#if r.status === 'review'}
		<p class="notice">Dieses Rezept wurde automatisch erkannt und noch nicht geprüft. <a href="/rezept/{r.id}/bearbeiten">Jetzt prüfen</a></p>
	{/if}

	{#snippet dishPicker(camera: string, gallery: string)}
		<!-- zwei Eingänge: "capture" öffnet am Handy direkt die Kamera, der andere die Galerie -->
		<form method="POST" action="?/dish" enctype="multipart/form-data" use:enhance={dishEnhance} class="dish-form">
			{#each [['dish-camera', true], ['dish-gallery', false]] as [id, cam] (id)}
				<input
					id={String(id)}
					name="photo"
					type="file"
					accept="image/*"
					capture={cam ? 'environment' : undefined}
					class="visually-hidden"
					onchange={(e) => e.currentTarget.files?.length && e.currentTarget.form?.requestSubmit()}
				/>
			{/each}
			{#if dishBusy}
				<span class="button small" aria-disabled="true">Wird hochgeladen …</span>
			{:else}
				<label for="dish-camera" class="button small">{camera}</label>
				<label for="dish-gallery" class="button small">{gallery}</label>
			{/if}
		</form>
	{/snippet}

	<article>
		{#if r.dish_photo_id}
			<figure class="hero">
				<img src="/foto/{r.dish_photo_id}/view" alt="Foto vom fertigen Gericht: {r.title}" />
			</figure>
		{/if}
		{#if form?.dishError}<p class="error" role="alert">{form.dishError}</p>{/if}
		<header>
			<div class="title-row">
				<h1>{r.title}</h1>
				<a class="button small edit" href="/rezept/{r.id}/bearbeiten">Bearbeiten</a>
			</div>
			{#if r.origin}<p class="origin">Rezept von <a href="/?von={encodeURIComponent(r.origin)}">{r.origin}</a></p>{/if}
			{#if r.description}<p class="lead">{r.description}</p>{/if}
			<p class="facts muted">
				{#if minutes(r.prep_min)}<span>Vorbereitung {minutes(r.prep_min)}</span>{/if}
				{#if minutes(r.cook_min)}<span>Garen {minutes(r.cook_min)}</span>{/if}
				{#if minutes(r.rest_min)}<span>Ruhen {minutes(r.rest_min)}</span>{/if}
				{#if r.source_text}<span>Quelle: {r.source_text}</span>{/if}
				{#if r.source_url}<span>Quelle: <a href={r.source_url} target="_blank" rel="noopener noreferrer">{host(r.source_url)}</a></span>{/if}
			</p>
			{#if r.course || r.tags.length}
				<p class="tags">
					{#if r.course}<a class="badge course" href="/?gang={r.course}">{COURSE_LABEL[r.course]}</a>{/if}
					{#each sortedTags as t}<a class="badge" class:free={!tagGroup(t)} href="/?tag={encodeURIComponent(t)}">{t}</a>{/each}
				</p>
			{/if}
			<div class="share">
				<button type="button" class="small" onclick={sharePdf} disabled={shareBusy}>
					<Icon name="share" size={18} />{shareBusy ? 'PDF wird erstellt …' : 'Teilen'}
				</button>
				<!-- eigene Ansicht statt Browser-PDF: in der installierten App gäbe es sonst keinen Weg zurück -->
				<a class="button small" href={pdfHref.replace('/pdf', '/pdf-ansicht')}>PDF ansehen</a>
				{#if hasDurations}
					<button type="button" class="small timer-toggle" aria-pressed={showTimers} onclick={toggleTimers}>
						<Icon name="timer" size={18} />Timer
					</button>
				{/if}
				{#if shareError}<span class="error" role="alert">{shareError}</span>{/if}
			</div>
		</header>

		<div class="layout">
			<section class="ingredients card">
				<h2>Zutaten</h2>
				<div class="controls">
					{#if r.servings_qty}
						<div class="servings" role="group" aria-label="Portionen">
							<button type="button" class="small" aria-label="weniger"
								onclick={() => (servings = Math.max(1, (servings ?? r.servings_qty!) - 1))}>−</button>
							<span>{formatQty(servings ?? r.servings_qty)} {r.servings_unit ?? ''}</span>
							<button type="button" class="small" aria-label="mehr"
								onclick={() => (servings = (servings ?? r.servings_qty!) + 1)}>+</button>
						</div>
					{/if}
					<select bind:value={system} aria-label="Einheiten">
						<option value="original">Einheiten wie im Original</option>
						<option value="metric">Metrisch (g / ml)</option>
					</select>
				</div>
				{#each groups as g}
					{#if g.name}<h3>{g.name}</h3>{/if}
					<ul>
						{#each g.items as ing}
							{@const d = display(ing.qty, ing.unit)}
							{@const dmax = ing.qty_max !== null ? display(ing.qty_max, ing.unit) : null}
							<li title={ing.original}>
								<span class="qty">
									{formatQty(d.qty)}{#if dmax}–{formatQty(dmax.qty)}{/if}
									{unitLabel(d.unit, dmax?.qty ?? d.qty)}
								</span>
								<span>{ing.item}{#if ing.note}<span class="muted">, {ing.note}</span>{/if}</span>
							</li>
						{/each}
					</ul>
				{/each}
			</section>

			<section class="steps">
				<div class="steps-head">
					<h2>Zubereitung</h2>
					{#if wakeSupported}
						<button type="button" class="small awake" aria-pressed={awake} onclick={toggleAwake}>
							{awake ? '☀ Bildschirm bleibt an' : 'Bildschirm anlassen'}
						</button>
					{/if}
				</div>
				<ol>
					{#each r.steps as s, i}
						<li class:done={done[i]}>
							<button type="button" class="step" aria-pressed={!!done[i]} onclick={() => (done[i] = !done[i])}>{s.text}</button>
							{#if showTimers && stepDurations[i].length}
								<div class="timers">
									{#each stepDurations[i] as d}
										{@const t = timerFor(r.id, i + 1, d.seconds)}
										{#if t}
											<button type="button" class="small timer running" class:ringing={isRinging(t)}
												aria-label="Timer {d.label} stoppen" onclick={() => stopTimer(t.id)}>
												<Icon name="timer" size={18} />
												<span class="clock">{isRinging(t) ? 'Zeit ist um!' : formatClock(remaining(t))}</span>
												<span class="stop">Stopp</span>
											</button>
										{:else}
											<button type="button" class="small timer" aria-label="Timer {d.label} starten"
												onclick={() => startTimer(r.id, r.title, i + 1, d.seconds)}>
												<Icon name="timer" size={18} />{d.label}
											</button>
										{/if}
									{/each}
								</div>
							{/if}
						</li>
					{/each}
				</ol>
				{#if r.steps.length > 1}<p class="hint muted">Tipp: Schritt antippen, um ihn abzuhaken.</p>{/if}
				{#if r.notes}
					<h2>Anmerkungen</h2>
					<p class="notes">{r.notes}</p>
				{/if}
			</section>
		</div>

		{#if r.photos.length}
			<section>
				<h2>{r.photos.some((p) => p.mime === 'application/pdf') ? 'Original' : 'Originalfotos'}</h2>
				<Photos photos={r.photos} />
			</section>
		{/if}

		<footer class="muted">
			<span>
				Erfasst von
				{#if r.created_by}<a href="/?erfasst={encodeURIComponent(r.created_by)}">{r.created_by}</a>{:else}–{/if}
				am {new Date(r.created_at + 'Z').toLocaleDateString('de-DE')}{#if r.updated_by && r.updated_by !== r.created_by}, zuletzt bearbeitet von {r.updated_by}{/if}
			</span>
			<div class="actions">
				{#if r.dish_photo_id}
					{@render dishPicker('📷 Neues Foto', '🖼 Aus Galerie')}
					<form method="POST" action="?/removeDish" use:enhance onsubmit={(e) => !confirm('Foto vom Gericht entfernen?') && e.preventDefault()}>
						<button class="small">Foto entfernen</button>
					</form>
				{:else}
					{@render dishPicker('📷 Foto vom Gericht', '🖼 Aus Galerie')}
				{/if}
			</div>
		</footer>
	</article>
{/if}

{#if prev || next}
	<nav class="browse" aria-label="Weitere Rezepte">
		{#if prev}
			<a href="/rezept/{prev.id}" rel="prev" onclick={(e) => { e.preventDefault(); browse('prev'); }}>
				<Icon name="chevron-left" /><span class="t">{prev.title}</span>
			</a>
		{:else}<span></span>{/if}
		{#if next}
			<a href="/rezept/{next.id}" rel="next" class="next" onclick={(e) => { e.preventDefault(); browse('next'); }}>
				<span class="t">{next.title}</span><Icon name="chevron-right" />
			</a>
		{/if}
	</nav>
	<p class="browse-hint muted"><span class="touch">Wischen</span><span class="keys">Pfeiltasten ← →</span> blättert zum vorherigen oder nächsten Rezept.</p>
{/if}
</div>

<style>
	.pane {
		/* eigener Name: beim Blättern schiebt nur das Rezept, Kopfzeile bleibt stehen */
		view-transition-name: rezept;
		transition: transform 0.25s ease-out;
		touch-action: pan-y pinch-zoom;
	}
	.pane.dragging {
		transition: none;
	}
	.browse {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.5rem;
		margin-top: 1.5rem;
	}
	.browse a {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 44px;
		min-width: 0;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		text-decoration: none;
		font-weight: 600;
	}
	.browse a:hover {
		border-color: var(--accent);
	}
	.browse a > :global(.icon) {
		color: var(--accent);
	}
	.browse .next {
		justify-content: flex-end;
		text-align: right;
		grid-column: 2;
	}
	.browse .t {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.browse-hint {
		margin: 0.5rem 0 0;
		font-size: 0.8rem;
		text-align: center;
	}
	.browse-hint .keys {
		display: none;
	}
	@media (hover: hover) and (pointer: fine) {
		.browse-hint .keys {
			display: inline;
		}
		.browse-hint .touch {
			display: none;
		}
	}
	.center {
		text-align: center;
		display: grid;
		justify-items: center;
		gap: 0.5rem;
	}
	.stack {
		display: grid;
		gap: 1rem;
	}
	.paste h3 {
		margin: 0;
	}
	.paste p {
		margin: 0;
	}
	.paste .stack {
		gap: 0.6rem;
	}
	.paste button {
		justify-self: start;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding-top: 1rem;
		border-top: 1px solid var(--border);
	}
	.buttons .push {
		margin-left: auto;
	}
	.spinner {
		width: 36px;
		height: 36px;
		border: 4px solid var(--accent-soft);
		border-top-color: var(--accent);
		border-radius: 50%;
		animation: spin 1s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.hero {
		position: relative;
		margin: 0 0 1rem;
	}
	.hero img {
		width: 100%;
		aspect-ratio: 16 / 9;
		max-height: 460px;
		object-fit: cover;
		border-radius: var(--radius);
		background: var(--accent-soft);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.dish-form {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.dish-form label {
		font-weight: 600;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}
	.title-row {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.share {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin: 0.25rem 0 0.5rem;
	}
	.share .error {
		margin: 0;
	}
	.title-row .edit {
		flex-shrink: 0;
		margin-top: 0.25rem;
	}
	h1 {
		margin: 0.25rem 0 0.5rem;
		font-size: clamp(1.7rem, 5vw, 2.4rem);
	}
	.origin {
		margin: -0.25rem 0 0.5rem;
		font-family: var(--serif);
		font-style: italic;
		font-size: 1.1rem;
	}
	.lead {
		font-size: 1.1rem;
		margin: 0 0 0.5rem;
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
		margin: 0;
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.tags a {
		text-decoration: none;
	}
	.tags .course {
		background: var(--accent);
		color: var(--accent-contrast);
	}
	.tags .free {
		background: none;
		border: 1px dashed var(--border);
		color: var(--muted);
	}
	.layout {
		display: grid;
		gap: 1.25rem;
		margin: 1.25rem 0;
	}
	@media (min-width: 800px) {
		.layout {
			grid-template-columns: minmax(280px, 1fr) 2fr;
			align-items: start;
		}
		.ingredients {
			position: sticky;
			top: 70px;
		}
	}
	.ingredients h2,
	.steps h2 {
		margin-top: 0;
	}
	.ingredients h3 {
		font-size: 1rem;
		margin: 1rem 0 0.25rem;
	}
	.controls {
		display: grid;
		gap: 0.5rem;
		margin-bottom: 0.75rem;
	}
	.servings {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	.servings span {
		font-weight: 600;
	}
	.ingredients ul {
		list-style: none;
		padding: 0;
		margin: 0;
	}
	.ingredients li {
		display: grid;
		grid-template-columns: 6.5rem 1fr;
		gap: 0.5rem;
		padding: 0.35rem 0;
		border-bottom: 1px dashed var(--border);
	}
	.qty {
		font-weight: 600;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.steps ol {
		list-style: none;
		padding-left: 0;
		counter-reset: step;
	}
	.steps-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.5rem;
	}
	.steps-head h2 {
		margin: 0;
	}
	.awake[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}
	.steps li {
		display: grid;
		grid-template-columns: 1.75rem 1fr;
		align-items: baseline;
		margin-bottom: 0.4rem;
		font-size: 1.05rem;
		counter-increment: step;
	}
	/* Eigene Nummer statt ::marker: sitzt auf der ersten Textzeile und hält Abstand zum Text */
	.steps li::before {
		content: counter(step) '.';
		grid-row: 1;
		text-align: right;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: var(--accent);
	}
	.steps li > * {
		grid-column: 2;
	}
	.steps li > .timers {
		grid-row: 2;
	}
	.step {
		display: block;
		width: 100%;
		text-align: left;
		font: inherit;
		font-weight: 400;
		line-height: 1.5;
		padding: 0.4rem 0.5rem 0.4rem 0.6rem;
		border: none;
		background: none;
		border-radius: 8px;
	}
	@media (hover: hover) {
		.step:hover {
			background: var(--accent-soft);
		}
	}
	.done {
		color: var(--muted);
	}
	.timer-toggle[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}
	.timers {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0.15rem 0 0.5rem 0.6rem;
	}
	.timer {
		font-size: 0.9rem;
		color: var(--accent);
		border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
	}
	.timer.running {
		background: var(--accent-soft);
		border-color: var(--accent);
	}
	.timer .clock {
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		color: var(--text);
	}
	.timer .stop {
		font-weight: 400;
		color: var(--muted);
	}
	.timer.ringing .clock {
		color: var(--accent);
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 0.15rem;
		min-height: 44px;
		margin: -0.25rem 0 0.25rem -0.35rem;
		padding-right: 0.5rem;
		color: var(--accent);
		font-weight: 600;
		text-decoration: none;
	}
	.back:hover {
		text-decoration: underline;
	}
	.done .step {
		color: var(--muted);
		text-decoration: line-through;
		text-decoration-color: color-mix(in srgb, var(--muted) 60%, transparent);
	}
	.done::before {
		color: var(--muted);
	}
	.hint {
		font-size: 0.85rem;
		margin: 0 0 1.5rem;
	}
	.notes {
		white-space: pre-line;
	}
	footer {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		flex-wrap: wrap;
		margin-top: 2rem;
		padding-top: 1rem;
		border-top: 1px solid var(--border);
		font-size: 0.9rem;
	}
</style>
