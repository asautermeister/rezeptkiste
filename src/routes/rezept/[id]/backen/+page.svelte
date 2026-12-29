<script lang="ts">
	import { t, uiLang } from '#lib/i18n/t.ts';
	import { msg } from '#lib/i18n/messages.ts';
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import { clockLabel, DEFAULT_BUFFER_MIN, fromInputs, MAX_PHASE_LABEL, parseHM, planBackwards, remainingLabel, toHM, toInputs } from '#lib/bake.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	let rows = $state(data.phases.map((p) => ({ ...p, on: true, name: p.label, value: toHM(p.seconds) })));
	let now = $state(0);
	onMount(() => {
		now = Date.now();
		const iv = setInterval(() => (now = Date.now()), 30_000);
		return () => clearInterval(iv);
	});
	// Wann ist alles durch? Nur mit gültigen Zeiten
	let total = $derived(rows.reduce((sum, r) => sum + (r.on ? (parseHM(r.value) ?? 0) : 0), 0));
	let invalid = $derived(rows.some((r) => r.on && parseHM(r.value) === null));
	let busy = $state(false);

	// „Fertig um“: vom gewünschten Ende zurückrechnen. Bleibt im Browser, abgeschickt werden nur die Phasen
	let mode = $state<'jetzt' | 'ziel'>('jetzt');
	let date = $state('');
	let time = $state('');
	let buffer = $state<number | null>(DEFAULT_BUFFER_MIN);
	let bufferOk = $derived(buffer === null || (Number.isInteger(buffer) && buffer >= 0 && buffer <= 240));
	let active = $derived(rows.filter((r) => r.on));
	let plan = $derived.by(() => {
		const end = fromInputs(date, time);
		if (mode !== 'ziel' || end === null || invalid || !bufferOk || !active.length) return null;
		const p = planBackwards(
			end,
			active.map((r) => parseHM(r.value) ?? 0),
			(buffer ?? 0) * 60
		);
		return { ...p, end, begin: new Map(active.map((r, i) => [r.step, p.begins[i]])) };
	});
	// Unter einer Minute zu spät zählt nicht: Die Uhr läuft weiter, während man liest
	let late = $derived(plan && now - plan.start >= 60_000 ? now - plan.start : 0);

	/** Vorschlag beim ersten Umschalten: das nächste 12 Uhr, das noch zu schaffen ist */
	function suggest() {
		if (date) return;
		const need = (total + active.length * (buffer ?? 0) * 60) * 1000;
		const noon = new Date();
		noon.setHours(12, 0, 0, 0);
		while (noon.getTime() - need < Date.now()) noon.setDate(noon.getDate() + 1);
		({ date, time } = toInputs(noon.getTime()));
	}
</script>

<svelte:head><title>{t('bake.start')} · {data.recipe.title}</title></svelte:head>

<p class="back"><a href="/rezept/{data.recipe.id}">← {data.recipe.title}</a></p>
<h1>{t('bake.start')}</h1>

{#if !rows.length}
	<p class="card">{t('bake.noTimes')}</p>
{:else}
	<p class="muted intro">{t('bake.startIntro')}</p>
	<form
		method="POST"
		class="stack"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update();
				busy = false;
			};
		}}
	>
		{#if now}
			<fieldset class="card when">
				<legend class="visually-hidden">{t('bake.when')}</legend>
				<label class="check"><input type="radio" name="wann" value="jetzt" bind:group={mode} /> <span>{t('bake.modeNow')}</span></label>
				<label class="check"><input type="radio" name="wann" value="ziel" bind:group={mode} onchange={suggest} /> <span>{t('bake.modeEnd')}</span></label>
				{#if mode === 'ziel'}
					<div class="target">
						<label>{t('bake.endDate')}<input type="date" bind:value={date} /></label>
						<label>{t('bake.endTime')}<input type="time" bind:value={time} /></label>
						<label class="buffer">
							{t('bake.buffer')}
							<input type="number" inputmode="numeric" min="0" max="240" step="1" bind:value={buffer} aria-describedby="puffer-hilfe" />
						</label>
						<small class="muted" id="puffer-hilfe">{t('bake.bufferHelp')}</small>
					</div>
				{/if}
			</fieldset>
		{/if}
		<ol class="card phases">
			{#each rows as row (row.step)}
				<li class:off={!row.on}>
					<label class="check">
						<input type="checkbox" name="an-{row.step}" value="1" bind:checked={row.on} />
						<span class="n" aria-hidden="true">{row.step}</span>
						<span class="visually-hidden">{t('bake.include', row.name || row.label)}</span>
					</label>
					<label class="name">
						<span class="visually-hidden">{t('bake.nameFor', row.step)}</span>
						<!-- Enter schließt nur die Eingabe ab, statt gleich den Backvorgang zu starten -->
						<input
							name="name-{row.step}"
							bind:value={row.name}
							placeholder={row.label}
							maxlength={MAX_PHASE_LABEL}
							autocomplete="off"
							enterkeyhint="done"
							disabled={!row.on}
							onkeydown={(e) => {
								if (e.key !== 'Enter' || e.isComposing) return;
								e.preventDefault();
								e.currentTarget.blur();
							}}
						/>
					</label>
					<label class="dur">
						<span class="visually-hidden">{t('bake.durationFor', row.name || row.label)}</span>
						<input
							name="dauer-{row.step}"
							bind:value={row.value}
							inputmode="numeric"
							autocomplete="off"
							disabled={!row.on}
							aria-invalid={row.on && parseHM(row.value) === null}
						/>
						<span class="unit" aria-hidden="true">h</span>
					</label>
					<div class="info">
						{#if row.on && plan?.begin.has(row.step)}
							<span class="begin">{t('bake.from', clockLabel(plan.begin.get(row.step)!, now, uiLang()))}</span>
						{/if}
						<span class="step">{row.text}</span>
					</div>
				</li>
			{/each}
		</ol>
		{#if invalid}
			<p class="error" role="alert">{t('bake.durationHint')}</p>
		{:else if mode === 'ziel' && now}
			{#if !bufferOk}
				<p class="error" role="alert">{t('bake.bufferHint')}</p>
			{:else if plan && late}
				<p class="error" role="status">
					{t('bake.tooLate', remainingLabel(late, uiLang()), clockLabel(now + plan.end - plan.start, now, uiLang()))}
				</p>
			{:else if plan}
				<p class="eta" role="status">
					{t('bake.beginAt')} <strong>{clockLabel(plan.start, now, uiLang())}</strong> → {t('bake.doneAt', clockLabel(plan.end, now, uiLang()))}
				</p>
				<p class="muted note">{t('bake.planNote')}</p>
			{:else if active.length}
				<p class="error" role="alert">{t('bake.endHint')}</p>
			{/if}
		{:else if total && now}
			<p class="eta">{t('bake.startNow')} → <strong>{t('bake.doneAt', clockLabel(now + total * 1000, now, uiLang()))}</strong></p>
		{/if}
		{#if form?.error}<p class="error" role="alert">{msg(uiLang(), form.error)}</p>{/if}
		<button class="primary" disabled={busy || invalid || !total}>🍞 {mode === 'ziel' ? t('bake.modeNow') : t('bake.start')}</button>
	</form>
{/if}

<style>
	.back {
		margin: 0 0 0.5rem;
	}
	.intro {
		margin-top: 0;
	}
	.stack {
		display: grid;
		gap: 0.9rem;
		max-width: 40rem;
	}
	.when {
		display: grid;
		margin: 0;
		padding: 0.5rem 1rem;
	}
	.target {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
		padding: 0.5rem 0;
	}
	.target label {
		display: grid;
		gap: 0.3rem;
		min-width: 0;
		font-weight: 600;
		font-size: 0.95rem;
	}
	.target input {
		min-width: 0;
		width: 100%;
	}
	.target .buffer,
	.target small {
		grid-column: 1 / -1;
	}
	.target .buffer input {
		max-width: 8rem;
	}
	.info {
		grid-column: 2 / -1;
		min-width: 0;
		font-size: 0.88rem;
	}
	.step {
		display: block;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--muted);
	}
	.begin {
		display: block;
		color: var(--accent);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.note {
		margin: 0;
		font-size: 0.92rem;
	}
	.phases {
		list-style: none;
		margin: 0;
		padding: 0.25rem 1rem;
	}
	.phases li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.2rem 0.6rem;
		padding: 0.5rem 0;
		border-bottom: 1px dashed var(--border);
	}
	.phases li:last-child {
		border-bottom: 0;
	}
	.check {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		font-weight: 400;
		min-height: 44px;
		cursor: pointer;
	}
	.check input {
		width: 1.3rem;
		min-height: 0;
		height: 1.3rem;
		flex: none;
		accent-color: var(--accent);
	}
	.n {
		display: inline-grid;
		place-items: center;
		width: 1.6rem;
		height: 1.6rem;
		flex: none;
		border-radius: 50%;
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 700;
		font-size: 0.85rem;
	}
	.name input {
		width: 100%;
		min-width: 0;
		text-overflow: ellipsis;
	}
	.off .name input {
		text-decoration: line-through;
	}
	.dur {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		flex: none;
	}
	.dur input {
		width: 4.5rem;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.dur input[aria-invalid='true'] {
		border-color: var(--danger);
	}
	.unit {
		color: var(--muted);
	}
	.eta {
		margin: 0;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
