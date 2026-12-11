<script lang="ts">
	import { tick } from 'svelte';

	interface Card {
		id: number;
		title: string;
		origin: string | null;
		minutes: number | null;
		thumb_photo_id: number | null;
	}

	const CARD_H = 220; // Höhe einer Karte im Sichtfenster (px)
	const SPIN_MS = 2200;
	const PREFS = 'rk-wuerfel-filter';
	const RECENT = 'rk-wuerfel-zuletzt';

	let dialog: HTMLDialogElement;
	let strip = $state<HTMLUListElement>();
	let veg = $state(false);
	let quick = $state(false);
	let phase = $state<'idle' | 'rolling' | 'done' | 'empty' | 'error'>('idle');
	let cards = $state<Card[]>([]);
	let winner = $state<Card | null>(null);
	let count = $state(0);
	let offset = $state(0);
	let spinning = $state(false);

	// localStorage kann fehlen (privates Fenster) – dann eben ohne Gedächtnis
	function load<T>(key: string, fallback: T): T {
		try {
			return JSON.parse(localStorage.getItem(key) ?? '') as T;
		} catch {
			return fallback;
		}
	}
	function save(key: string, value: unknown) {
		try {
			localStorage.setItem(key, JSON.stringify(value));
		} catch {
			/* egal */
		}
	}

	function minutes(m: number | null) {
		if (!m) return null;
		return m >= 60 ? `${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ''}` : `${m} Min.`;
	}

	function open() {
		const prefs = load(PREFS, { veg: false, quick: false });
		veg = !!prefs.veg;
		quick = !!prefs.quick;
		dialog.showModal();
		roll();
	}

	async function roll() {
		if (phase === 'rolling') return;
		phase = 'rolling';
		save(PREFS, { veg, quick });
		const recent = load<number[]>(RECENT, []);
		const params = new URLSearchParams();
		if (veg) params.set('veg', '1');
		if (quick) params.set('schnell', '1');
		if (recent.length) params.set('ohne', recent.join(','));

		let data: { count: number; winner: Card | null; reel: Card[] };
		try {
			const res = await fetch(`/wuerfeln?${params}`);
			if (!res.ok) throw new Error(String(res.status));
			data = await res.json();
		} catch {
			phase = 'error';
			return;
		}
		count = data.count;
		if (!data.winner) {
			winner = null;
			phase = 'empty';
			return;
		}

		// Streifen: die anderen Karten (bei wenigen Rezepten mehrfach), der Treffer ganz unten
		const filler = data.reel.length ? data.reel : [data.winner];
		const seq: Card[] = [];
		while (seq.length < 14) seq.push(...filler);
		cards = [...seq.slice(0, 14), data.winner];

		spinning = false;
		offset = 0;
		await tick();
		strip?.getBoundingClientRect(); // Startposition übernehmen, bevor die Animation beginnt

		const target = -(cards.length - 1) * CARD_H;
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!still) {
			spinning = true;
			offset = target;
			await new Promise((r) => setTimeout(r, SPIN_MS + 50));
		} else {
			offset = target;
		}
		spinning = false;
		winner = data.winner;
		phase = 'done';
		save(RECENT, [data.winner.id, ...recent.filter((id) => id !== data.winner!.id)].slice(0, 5));
	}
</script>

<button type="button" class="dice-open" aria-label="Was koche ich heute? Zufällig ein Rezept würfeln" onclick={open}>
	<span class="die" aria-hidden="true">🎲</span>
	<span class="long">Was koche ich heute?</span><span class="short">Würfeln</span>
</button>

<dialog
	bind:this={dialog}
	aria-labelledby="dice-title"
	onclick={(e) => e.target === dialog && dialog.close()}
>
	<div class="box">
		<header>
			<h2 id="dice-title">Was koche ich heute?</h2>
			<button type="button" class="close" aria-label="Schließen" onclick={() => dialog.close()}>✕</button>
		</header>

		<div class="filters" role="group" aria-label="Filter">
			<label class="chip">
				<input type="checkbox" bind:checked={veg} onchange={roll} disabled={phase === 'rolling'} />
				<span>vegetarisch</span>
			</label>
			<label class="chip">
				<input type="checkbox" bind:checked={quick} onchange={roll} disabled={phase === 'rolling'} />
				<span>schnell (bis 30 Min.)</span>
			</label>
		</div>

		{#if phase === 'empty'}
			<div class="empty">
				{#if veg || quick}
					<p>Kein Hauptgericht passt zu diesem Filter.</p>
					<p class="muted">Filter lockern – oder fehlt bei passenden Rezepten die Kategorie „vegetarisch“ bzw. die Zeit?</p>
				{:else}
					<p>Noch keine Hauptgerichte in der Kiste.</p>
					<p class="muted">Beim Bearbeiten eines Rezepts lässt sich der Gang „Hauptgericht“ setzen; Admins können ihn in der Verwaltung für alle Rezepte bestimmen lassen.</p>
				{/if}
			</div>
		{:else if phase === 'error'}
			<p class="empty error">Das hat nicht geklappt. Bitte nochmal würfeln.</p>
		{:else}
			<div class="window" class:landed={phase === 'done'} style:height="{CARD_H}px">
				<ul
					bind:this={strip}
					class="strip"
					class:spinning
					style:transform="translateY({offset}px)"
					style:transition-duration={spinning ? `${SPIN_MS}ms` : '0ms'}
					aria-hidden="true"
				>
					{#each cards as c, i (i)}
						<li style:height="{CARD_H}px">
							{#if c.thumb_photo_id}
								<img src="/foto/{c.thumb_photo_id}/view" alt="" />
							{:else}
								<div class="ph">{c.title.slice(0, 1)}</div>
							{/if}
							<span class="title">{c.title}</span>
						</li>
					{/each}
				</ul>
			</div>

			<div class="result" aria-live="polite">
				{#if phase === 'done' && winner}
					<p class="facts muted">
						{#if winner.origin}<span>von {winner.origin}</span>{/if}
						{#if minutes(winner.minutes)}<span>{minutes(winner.minutes)}</span>{/if}
						<span>eins von {count} {count === 1 ? 'Hauptgericht' : 'Hauptgerichten'}</span>
					</p>
					<span class="visually-hidden">Heute: {winner.title}</span>
				{:else}
					<p class="facts muted">Würfelt …</p>
				{/if}
			</div>
		{/if}

		<div class="actions">
			{#if phase === 'done' && winner}
				<a class="button primary" href="/rezept/{winner.id}" onclick={() => dialog.close()}>Zum Rezept</a>
			{/if}
			<button type="button" onclick={roll} disabled={phase === 'rolling'}>
				<span class="die" class:rolling={phase === 'rolling'} aria-hidden="true">🎲</span>
				{phase === 'done' ? 'Nochmal würfeln' : 'Würfeln'}
			</button>
		</div>
	</div>
</dialog>

<style>
	.dice-open {
		gap: 0.4rem;
		background: var(--accent-soft);
		border-color: var(--accent-soft);
		color: var(--accent);
	}
	.dice-open .short {
		display: none;
	}
	@media (max-width: 559px) {
		.dice-open .long {
			display: none;
		}
		.dice-open .short {
			display: inline;
		}
	}
	.dice-open:hover .die {
		transform: rotate(-20deg);
	}
	.die {
		display: inline-block;
		transition: transform 0.2s;
	}
	.die.rolling {
		animation: tumble 0.6s linear infinite;
	}
	@keyframes tumble {
		to {
			transform: rotate(360deg);
		}
	}

	dialog {
		/* oben verankert, damit der Dialog nicht springt, wenn sich seine Höhe ändert */
		margin: max(1rem, 8vh) auto auto;
		width: min(28rem, calc(100vw - 2rem));
		max-height: calc(100dvh - 2rem);
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 16px;
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 20px 60px rgb(0 0 0 / 0.25);
	}
	dialog::backdrop {
		background: rgb(30 20 10 / 0.45);
		backdrop-filter: blur(2px);
	}
	dialog[open] {
		animation: rise 0.25s ease-out;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(12px) scale(0.98);
		}
	}
	.box {
		display: grid;
		gap: 1rem;
		padding: 1rem 1.25rem 1.25rem;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	h2 {
		margin: 0;
		font-size: 1.35rem;
	}
	.close {
		width: 44px;
		padding: 0;
		border-color: transparent;
		background: none;
		font-size: 1.1rem;
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		cursor: pointer;
		font-weight: 600;
	}
	.chip input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
		min-height: 0;
	}
	.chip span {
		padding: 0.4rem 0.85rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--bg);
		font-size: 0.9rem;
	}
	.chip input:checked + span {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-contrast);
	}
	.chip input:checked + span::before {
		content: '✓ ';
	}
	.chip input:focus-visible + span {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.window {
		position: relative;
		overflow: hidden;
		border-radius: 12px;
		background: var(--accent-soft);
		/* Karten oben und unten ausblenden – wirkt wie eine Trommel */
		mask-image: linear-gradient(to bottom, transparent, #000 18%, #000 82%, transparent);
	}
	.window.landed {
		mask-image: none;
		animation: pop 0.45s cubic-bezier(0.3, 1.6, 0.5, 1);
		box-shadow: 0 0 0 3px var(--accent);
	}
	@keyframes pop {
		0% {
			transform: scale(0.96);
		}
		60% {
			transform: scale(1.03);
		}
		100% {
			transform: scale(1);
		}
	}
	.strip {
		list-style: none;
		margin: 0;
		padding: 0;
		transition-property: transform;
		/* schnell los, langsam auslaufen – wie eine Walze am Spielautomaten */
		transition-timing-function: cubic-bezier(0.12, 0.8, 0.22, 1);
		will-change: transform;
	}
	.strip li {
		position: relative;
		overflow: hidden;
	}
	.strip img,
	.ph {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.ph {
		display: grid;
		place-items: center;
		font-family: var(--serif);
		font-size: 5rem;
		font-weight: 700;
		color: color-mix(in srgb, var(--accent) 45%, transparent);
	}
	.title {
		position: absolute;
		inset: auto 0 0 0;
		padding: 2.5rem 1rem 0.8rem;
		background: linear-gradient(to top, rgb(0 0 0 / 0.75), transparent);
		color: #fff;
		font-family: var(--serif);
		font-size: 1.35rem;
		font-weight: 700;
		line-height: 1.2;
	}
	/* ohne Foto: Titel direkt auf der hellen Fläche statt dunklem Verlauf */
	.ph + .title {
		background: none;
		color: var(--accent);
	}
	.spinning .title {
		filter: blur(0.6px);
	}

	.result {
		min-height: 1.5rem;
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
		margin: 0;
	}
	.empty {
		margin: 0;
		padding: 1rem;
		border-radius: 12px;
		background: var(--bg);
	}
	.empty p {
		margin: 0 0 0.4rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.actions > * {
		flex: 1 1 10rem;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
	@media (prefers-reduced-motion: reduce) {
		dialog[open],
		.window.landed,
		.die.rolling {
			animation: none;
		}
	}
</style>
