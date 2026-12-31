<script lang="ts">
	import { onMount } from 'svelte';
	import { t, uiLang } from '#lib/i18n/t.ts';
	import { clockLabel, remainingLabel } from '#lib/bake.ts';
	import type { Bake } from '#lib/server/bakes.ts';

	/** Laufende Backvorgänge als schmale Zeilen über dem Rezept – ein Tipp wechselt dorthin. */
	let { bakes, recipeId }: { bakes: Bake[]; recipeId: number } = $props();

	// 0 = noch nicht im Browser – dann ohne Uhrzeiten (Zeitzone des Handys)
	let now = $state(0);
	onMount(() => {
		const tick = () => (now = Date.now());
		tick();
		const iv = setInterval(tick, 10_000);
		// Nach dem Entsperren sofort die richtige Restzeit zeigen
		document.addEventListener('visibilitychange', tick);
		return () => {
			clearInterval(iv);
			document.removeEventListener('visibilitychange', tick);
		};
	});

	// Zuerst die Backvorgänge zu diesem Rezept, dann was am ehesten Aufmerksamkeit braucht
	let rows = $derived(
		bakes
			.map((b) => {
				const cur = b.phases.find((p) => p.started_at !== null && p.done_at === null);
				return { b, cur, here: b.recipe_id === recipeId, end: cur?.ends_at ?? 0 };
			})
			.toSorted((x, y) => Number(y.here) - Number(x.here) || x.end - y.end)
	);
</script>

<nav class="bakes" aria-label={t('bake.running')}>
	{#each rows as { b, cur, end } (b.id)}
		<a href="/backen/{b.id}" class={{ due: !cur || (now && end <= now) }}>
			<span aria-hidden="true">🍞</span>
			<span class="what">
				<strong>{cur?.label ?? t('bake.isDone', b.title)}</strong>
				{#if cur}<small>{b.title} · {t('bake.phase', cur.position + 1, b.phases.length)}</small>{/if}
			</span>
			<span class="time">
				{#if !cur}
					{t('bake.allDoneShort')}
				{:else if now && end <= now}
					{t('bake.dueShort')}
				{:else if now}
					<strong>{remainingLabel(end - now, uiLang())}</strong>
					<small>{t('bake.doneAt', clockLabel(end, now, uiLang()))}</small>
				{/if}
			</span>
			<span class="chev" aria-hidden="true">›</span>
		</a>
	{/each}
</nav>

<style>
	.bakes {
		display: grid;
		gap: 0.4rem;
		margin-bottom: 1rem;
	}
	a {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 52px;
		padding: 0.4rem 0.75rem;
		background: var(--accent-soft);
		border: 1px solid transparent;
		border-radius: var(--radius);
		color: var(--text);
		text-decoration: none;
		line-height: 1.25;
	}
	a:hover,
	.due {
		border-color: var(--accent);
	}
	.what,
	.time {
		display: grid;
		min-width: 0;
	}
	.what {
		flex: 1;
	}
	.what > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	small {
		color: var(--muted);
	}
	.time {
		flex: none;
		max-width: 45%;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.time strong,
	.due .time {
		color: var(--accent);
	}
	.due .time {
		font-weight: 600;
		font-size: 0.92rem;
	}
	.chev {
		color: var(--muted);
		font-size: 1.2rem;
	}
	@media print {
		.bakes {
			display: none;
		}
	}
</style>
