<script lang="ts">
	import { t, uiLang } from '#lib/i18n/t.ts';
	import { clockLabel, remainingLabel } from '#lib/bake.ts';
	import type { Bake } from '#lib/server/bakes.ts';
	import Placeholder from './Placeholder.svelte';

	/** now = 0: noch nicht im Browser – dann ohne Uhrzeiten (Zeitzone des Handys) */
	let { bake: b, now }: { bake: Bake; now: number } = $props();
	let cur = $derived(b.phases.find((p) => p.started_at !== null && p.done_at === null));
	let left = $derived(cur?.ends_at && now ? cur.ends_at - now : null);
</script>

<a href="/backen/{b.id}" class={['bake', { due: left !== null && left <= 0 }]}>
	{#if b.thumb_photo_id}
		<img src="/foto/{b.thumb_photo_id}/thumb" alt="" loading="lazy" />
	{:else}
		<div class="ph"><Placeholder course="gebaeck" compact /></div>
	{/if}
	<div>
		<strong>{b.title}</strong>
		{#if cur}
			<small class="muted">{t('bake.phase', cur.position + 1, b.phases.length)} · {cur.label}</small>
			{#if left === null}
				<span class="cd">&nbsp;</span>
			{:else if left > 0}
				<span class="cd">{t('bake.doneIn', remainingLabel(left, uiLang()))} · {clockLabel(cur.ends_at!, now, uiLang())}</span>
			{:else}
				<span class="badge processing">{t('bake.dueShort')}</span>
			{/if}
		{:else}
			<span class="badge">{t('bake.allDoneShort')}</span>
		{/if}
	</div>
</a>

<style>
	.bake {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		padding: 0.6rem;
		background: var(--accent-soft);
		border: 1px solid var(--accent);
		border-radius: var(--radius);
		color: inherit;
		text-decoration: none;
		height: 100%;
	}
	img,
	.ph {
		width: 64px;
		height: 64px;
		flex: none;
		object-fit: cover;
		border-radius: 8px;
		overflow: hidden;
		background: var(--surface);
	}
	div {
		display: grid;
		gap: 0.15rem;
		justify-items: start;
		min-width: 0;
	}
	strong {
		font-family: var(--serif);
		line-height: 1.25;
	}
	.cd {
		font-weight: 700;
		color: var(--accent);
		font-variant-numeric: tabular-nums;
	}
	.badge {
		font-size: 0.85rem;
	}
</style>
