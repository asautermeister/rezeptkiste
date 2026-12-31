<script lang="ts">
	import { t, uiLang } from '#lib/i18n/t.ts';
	import { msg } from '#lib/i18n/messages.ts';
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import { clockLabel, countdown, dateLabel, toHM } from '#lib/bake.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let b = $derived(data.bake);

	// Uhrzeiten nur im Browser (Zeitzone des Handys); vorher zeigt die Seite keine
	let now = $state(0);
	onMount(() => {
		now = Date.now();
		const iv = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(iv);
	});

	let cur = $derived(b.phases.find((p) => p.started_at !== null && p.done_at === null));
	let next = $derived(cur ? b.phases.find((p) => p.position > cur!.position) : undefined);
	let left = $derived(cur?.ends_at && now ? cur.ends_at - now : null);
	let due = $derived(left !== null && left <= 0);
	let progress = $derived(
		cur?.started_at && cur.ends_at && now ? Math.min(100, Math.max(0, ((now - cur.started_at) / (cur.ends_at - cur.started_at)) * 100)) : 0
	);
	// Voraussichtliche Zeiten der kommenden Phasen: hintereinander ab dem Ende der laufenden
	let planned = $derived.by(() => {
		const at = new Map<number, number>();
		let tm = Math.max(now, cur?.ends_at ?? now);
		for (const p of b.phases) {
			if (p.started_at !== null) continue;
			at.set(p.position, tm);
			tm += p.seconds * 1000;
		}
		return { at, end: tm };
	});

	let showTime = $state(false);
	let busy = $state(false);
	const busyEnhance: Parameters<typeof enhance>[1] = () => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
			showTime = false;
		};
	};
	let photoBusy = $state(false);
</script>

<svelte:head>
	<title>{due && cur ? `⏰ ${t('bake.isDone', cur.label)}` : b.title} · {t('bake.bake')}</title>
</svelte:head>

<p class="back"><a href={b.recipe_id ? `/rezept/${b.recipe_id}` : '/backen'}>← {b.title}</a></p>
<h1>{b.status === 'done' ? t('bake.log') : t('bake.baking')}</h1>
{#if b.status === 'done'}
	<p class="muted sub">{b.title} · {t('bake.bakedOn', now ? dateLabel(b.finished_at ?? b.started_at, uiLang()) : '')}</p>
{/if}

{#if b.status === 'running'}
	{#if cur}
		<section class="card current">
			<p class="muted fine">{t('bake.phase', cur.position + 1, b.phases.length)}</p>
			<h2>{cur.label}</h2>
			{#if due}
				<p class="notice due" role="alert">⏰ {next ? t('bake.dueNext', next.label) : t('bake.dueLast')}</p>
			{:else}
				<p class="big" aria-label={t('bake.remaining')}>{left !== null ? countdown(left) : ' '}</p>
				<div class="bar" aria-hidden="true"><i style:width="{progress}%"></i></div>
				<p class="muted fine">{cur.ends_at && now ? t('bake.doneAtClock', clockLabel(cur.ends_at, now, uiLang())) : ' '}</p>
			{/if}
			<div class="buttons">
				<button type="button" onclick={() => (showTime = !showTime)} aria-expanded={showTime}>{t('bake.changeTime')}</button>
				<form method="POST" action="?/next" {@attach enhance(busyEnhance)}>
					<button class="primary" disabled={busy}>{next ? t('bake.next', next.label) : t('bake.finish')}</button>
				</form>
			</div>
			{#if showTime}
				<form method="POST" action="?/time" class="time" {@attach enhance(busyEnhance)}>
					<label>
						{t('bake.howLong')}
						<input name="rest" value={left !== null && left > 0 ? toHM(left / 1000) : '0:30'} inputmode="numeric" autocomplete="off" />
					</label>
					<button disabled={busy}>{t('bake.apply')}</button>
				</form>
			{/if}
			{#if form && 'timeError' in form}<p class="error" role="alert">{msg(uiLang(), form.timeError)}</p>{/if}
		</section>
	{:else}
		<section class="card current">
			<h2>{t('bake.allDone')}</h2>
			<p class="muted">{t('bake.keepOrFinish')}</p>
			<div class="buttons">
				<form method="POST" action="?/finish" {@attach enhance()}>
					<input type="hidden" name="keep" value="1" />
					<button class="primary">{t('bake.toLog')}</button>
				</form>
				<form method="POST" action="?/finish" {@attach enhance()}>
					<button>{t('bake.finishNoLog')}</button>
				</form>
			</div>
		</section>
	{/if}
{/if}

<h2 class="sec">{t('bake.timeline')}</h2>
<ol class="card timeline">
	{#each b.phases as p (p.position)}
		{const state = $derived(p.done_at !== null ? 'done' : p === cur ? 'now' : 'later')}
		{const at = $derived(p.started_at ?? planned.at.get(p.position) ?? null)}
		<li class={state}>
			<span class="tm">{at && now ? `${state === 'later' ? '~' : ''}${clockLabel(at, now, uiLang())}` : ''}</span>
			<span class="what">{state === 'done' ? '✓' : state === 'now' ? '▶' : '·'} {p.label}</span>
		</li>
	{/each}
	{#if b.status === 'running' && now}
		<li class="later end"><span class="tm">~{clockLabel(planned.end, now, uiLang())}</span><span class="what">{t('bake.done')}</span></li>
	{/if}
</ol>

<h2 class="sec">{t('admin.photosWord')}</h2>
<p class="muted fine hint">{t('bake.photoHint')}</p>
{#if b.photos.length}
	<ul class="photos">
		{#each b.photos as id (id)}
			<li>
				<a href="/foto/{id}/view" target="_blank" rel="noopener"><img src="/foto/{id}/thumb" alt={t('bake.photoAlt')} /></a>
				<form method="POST" action="?/removePhoto" {@attach enhance()}>
					<input type="hidden" name="id" value={id} />
					<button class="link remove" aria-label={t('bake.removePhoto')}>✕</button>
				</form>
			</li>
		{/each}
	</ul>
{/if}
<form
	method="POST"
	action="?/photo"
	enctype="multipart/form-data"
	class="upload"
	{@attach enhance(() => {
		photoBusy = true;
		return async ({ update }) => {
			await update({ reset: true });
			photoBusy = false;
		};
	})}
>
	{#each [['bake-camera', true], ['bake-gallery', false]] as [id, cam] (id)}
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
	{#if photoBusy}
		<span class="button small" aria-disabled="true">{t('bake.uploading')}</span>
	{:else}
		<label for="bake-camera" class="button small">📷 {t('new.photo')}</label>
		<label for="bake-gallery" class="button small">🖼 {t('bake.gallery')}</label>
	{/if}
</form>
{#if form && 'photoError' in form}<p class="error" role="alert">{msg(uiLang(), form.photoError)}</p>{/if}

<h2 class="sec">{t('bake.note')}</h2>
<form method="POST" action="?/note" class="note" {@attach enhance(() => async ({ update }) => update({ reset: false }))}>
	<textarea name="note" rows="3" maxlength="2000" placeholder={t('bake.notePlaceholder')}>{b.note ?? ''}</textarea>
	<div class="row">
		<button class="small">{t('bake.saveNote')}</button>
		{#if form && 'noteOk' in form}<span class="ok" role="status">✓ {t('common.saved')}</span>{/if}
	</div>
</form>

<form
	method="POST"
	action="?/finish"
	class="drop"
	onsubmit={(e) => !confirm(b.status === 'done' ? t('bake.deleteConfirm') : t('bake.cancelConfirm')) && e.preventDefault()}
>
	<button class="link danger">{b.status === 'done' ? t('bake.deleteFromLog') : t('bake.cancel')}</button>
</form>

<style>
	.back {
		margin: 0 0 0.5rem;
	}
	h1 {
		margin-bottom: 0.25rem;
	}
	.sub {
		margin-top: 0;
	}
	.current {
		text-align: center;
		margin-top: 1rem;
		max-width: 40rem;
	}
	.current h2 {
		margin: 0.1rem 0 0;
	}
	.current .fine {
		margin: 0;
	}
	.fine {
		font-size: 0.9rem;
	}
	.big {
		font-size: clamp(2.6rem, 12vw, 3.6rem);
		font-weight: 700;
		color: var(--accent);
		margin: 0.4rem 0 0;
		font-variant-numeric: tabular-nums;
		line-height: 1.1;
	}
	.bar {
		height: 8px;
		background: var(--border);
		border-radius: 4px;
		overflow: hidden;
		margin: 0.75rem 0 0.4rem;
	}
	.bar i {
		display: block;
		height: 100%;
		background: var(--accent);
	}
	.due {
		margin: 0.9rem 0 0;
		font-weight: 600;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		justify-content: center;
		margin-top: 1rem;
	}
	.buttons form {
		display: contents;
	}
	.time {
		display: flex;
		gap: 0.5rem;
		align-items: end;
		justify-content: center;
		flex-wrap: wrap;
		margin-top: 0.9rem;
		text-align: left;
	}
	.time input {
		width: 8rem;
	}
	.sec {
		font-size: 1.05rem;
		margin: 1.5rem 0 0.5rem;
	}
	.timeline {
		list-style: none;
		margin: 0;
		padding: 0.5rem 1rem;
		max-width: 40rem;
	}
	/* Uhrzeit-Spalte so breit wie die längste („morgen 06:25“), nicht fest */
	.timeline {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.35rem 0.9rem;
	}
	.timeline li {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: baseline;
	}
	.tm {
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.done .what {
		color: var(--muted);
	}
	li.now .what {
		font-weight: 700;
		color: var(--accent);
	}
	.later .what {
		color: var(--muted);
	}
	.end .what {
		font-style: italic;
	}
	.hint {
		margin: -0.25rem 0 0.6rem;
	}
	.photos {
		list-style: none;
		padding: 0;
		margin: 0 0 0.6rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.photos li {
		position: relative;
	}
	.photos img {
		width: 96px;
		height: 96px;
		object-fit: cover;
		border-radius: 8px;
	}
	.remove {
		position: absolute;
		top: 0;
		right: 0;
		min-height: 32px;
		min-width: 32px;
		background: var(--surface);
		border-radius: 0 8px 0 8px;
		color: var(--text);
	}
	.upload {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.note {
		display: grid;
		gap: 0.5rem;
		max-width: 40rem;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	.ok {
		color: var(--ok);
	}
	.drop {
		margin-top: 1.5rem;
	}
	.drop .danger {
		color: var(--danger);
	}
</style>
