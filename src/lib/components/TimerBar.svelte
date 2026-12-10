<script lang="ts">
	import { addMinute, formatClock, initTimers, isRinging, remaining, ring, stopTimer, timers } from '#lib/timers.svelte.ts';
	import Icon from './Icon.svelte';

	/** Laufende Küchen-Timer, unten am Bildschirm über allen Seiten. */
	$effect(() => initTimers());

	let height = $state(0);
	let anyRinging = $derived(timers.list.some((t) => isRinging(t)));
	// was zuerst fertig wird, steht oben
	let sorted = $derived(timers.list.toSorted((a, b) => a.endsAt - b.endsAt));

	// Klingeln wiederholen, bis jemand reagiert – höchstens drei Minuten lang
	$effect(() => {
		if (!anyRinging) return;
		ring();
		const started = Date.now();
		const t = setInterval(() => {
			if (Date.now() - started > 3 * 60_000) clearInterval(t);
			else ring();
		}, 2500);
		return () => clearInterval(t);
	});

	// Im Tab-Titel sieht man den Alarm auch aus einem anderen Tab heraus
	$effect(() => {
		if (!anyRinging) return;
		const before = document.title;
		document.title = '⏰ Zeit ist um!';
		return () => (document.title = before);
	});
</script>

{#if timers.list.length}
	<div class="space" style:height="{height}px"></div>
	<aside class="bar" bind:clientHeight={height} aria-label="Timer">
		{#each sorted as t (t.id)}
			{@const left = remaining(t)}
			{@const ringing = isRinging(t)}
			<div class="timer" class:ringing role={ringing ? 'alert' : undefined}>
				<Icon name="timer" size={22} />
				<a class="what" href="/rezept/{t.recipeId}">
					<strong>{ringing ? 'Zeit ist um!' : `Schritt ${t.step}`}</strong>
					<small>{t.recipeTitle}</small>
				</a>
				<span class="clock" aria-live="off">{formatClock(left)}</span>
				<button type="button" class="small" onclick={() => addMinute(t.id)} aria-label="Eine Minute dazu">+1</button>
				<button type="button" class="small" class:primary={ringing} onclick={() => stopTimer(t.id)}>
					{ringing ? 'Aus' : 'Stopp'}
				</button>
			</div>
		{/each}
	</aside>
{/if}

<style>
	.bar {
		position: fixed;
		inset: auto 0 0 0;
		z-index: 20;
		display: grid;
		gap: 0.4rem;
		padding: 0.5rem max(0.75rem, env(safe-area-inset-left)) calc(0.5rem + env(safe-area-inset-bottom));
		background: var(--surface);
		border-top: 1px solid var(--border);
		box-shadow: 0 -4px 16px rgb(0 0 0 / 0.08);
	}
	.timer {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		max-width: 60rem;
		width: 100%;
		margin: 0 auto;
		color: var(--accent);
	}
	.what {
		display: grid;
		flex: 1;
		min-width: 0;
		color: var(--text);
		text-decoration: none;
		line-height: 1.2;
	}
	.what small {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
	}
	.clock {
		font-size: 1.35rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: var(--text);
	}
	.timer .small {
		min-width: 44px;
		padding-inline: 0.6rem;
	}
	.ringing {
		animation: pulse 1s ease-in-out infinite;
	}
	.ringing .clock,
	.ringing strong {
		color: var(--accent);
	}
	@keyframes pulse {
		50% {
			opacity: 0.55;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ringing {
			animation: none;
		}
	}
</style>
