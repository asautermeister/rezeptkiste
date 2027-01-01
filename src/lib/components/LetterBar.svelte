<script lang="ts" module>
	export const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
	/** Anfangsbuchstabe fürs Sprungregister: Ä zählt als A, Ziffern und Zeichen als # */
	export function letterOf(title: string): string {
		const c = title.trim().normalize('NFD').charAt(0).toUpperCase();
		return /^[A-Z]$/.test(c) ? c : '#';
	}
</script>

<script lang="ts">
	import { t } from '#lib/i18n/t.ts';

	interface Props {
		/** Buchstaben, zu denen es Rezepte gibt */
		present: Set<string>;
		/** zum Buchstaben springen; focus: per Tastatur gewählt, dann den Fokus mitnehmen */
		onjump: (letter: string, focus: boolean) => void;
	}
	let { present, onjump }: Props = $props();

	let bar: HTMLElement | undefined = $state();
	let dragging = $state<string | null>(null);
	let chosen = $state<string | null>(null);
	// nur ein Buchstabe liegt in der Tab-Reihenfolge, weiter geht es mit den Pfeiltasten
	let tabStop = $derived(chosen && present.has(chosen) ? chosen : LETTERS.find((l) => present.has(l)));

	/** Gibt es den Buchstaben nicht: der nächste danach, am Ende der letzte davor */
	function nearest(i: number): string {
		return LETTERS.slice(i).find((l) => present.has(l)) ?? LETTERS.slice(0, i).findLast((l) => present.has(l)) ?? LETTERS[i];
	}
	function follow(e: PointerEvent) {
		const box = bar!.getBoundingClientRect();
		const i = Math.floor(((e.clientY - box.top) / box.height) * LETTERS.length);
		const letter = nearest(Math.min(LETTERS.length - 1, Math.max(0, i)));
		if (letter === dragging) return;
		dragging = chosen = letter;
		onjump(letter, false);
	}
	function onkeydown(e: KeyboardEvent & { currentTarget: HTMLButtonElement }, letter: string) {
		const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
		if (!step) return;
		e.preventDefault();
		const list = LETTERS.filter((l) => present.has(l));
		const next = list[list.indexOf(letter) + step];
		if (!next) return;
		chosen = next;
		(bar!.children[LETTERS.indexOf(next)] as HTMLElement).focus();
	}
</script>

<div class="wrap">
	<div
		class="bar"
		role="group"
		aria-label={t('home.letters')}
		bind:this={bar}
		onpointerdown={(e) => {
			if (e.button !== 0) return;
			e.currentTarget.setPointerCapture(e.pointerId);
			follow(e);
		}}
		onpointermove={(e) => dragging && follow(e)}
		onpointerup={() => (dragging = null)}
		onpointercancel={() => (dragging = null)}
	>
		{#each LETTERS as l (l)}
			<button
				type="button"
				class={{ none: !present.has(l), current: dragging === l }}
				disabled={!present.has(l)}
				tabindex={l === tabStop ? 0 : -1}
				aria-label={t('home.letter', l)}
				onkeydown={(e) => onkeydown(e, l)}
				onclick={(e) => e.detail === 0 && onjump(l, true)}>{l}</button
			>
		{/each}
	</div>
	{#if dragging}<div class="bubble" aria-hidden="true">{dragging}</div>{/if}
</div>

<style>
	/* Höhe so, dass unter der Leiste noch Platz für laufende Timer bleibt */
	.wrap {
		position: sticky;
		top: 4.75rem;
		height: min(calc(100dvh - 12.5rem), 40rem);
		z-index: 5;
	}
	.bar {
		display: flex;
		flex-direction: column;
		height: 100%;
		width: 1.75rem;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		cursor: pointer;
	}
	button {
		all: unset;
		flex: 1;
		min-height: 0;
		display: grid;
		place-items: center;
		font-size: 0.72rem;
		font-weight: 700;
		line-height: 1;
		color: var(--accent);
		border-radius: 6px;
	}
	button:hover,
	.current {
		background: var(--accent-soft);
	}
	.none {
		color: var(--muted);
		font-weight: 400;
		opacity: 0.45;
		background: none;
	}
	button:focus-visible {
		outline: 2px solid var(--accent);
	}
	.bubble {
		position: absolute;
		top: 35%;
		right: 2.75rem;
		width: 4.5rem;
		height: 4.5rem;
		display: grid;
		place-items: center;
		border-radius: var(--radius);
		background: var(--accent);
		color: var(--accent-contrast);
		font-family: var(--serif);
		font-size: 2.5rem;
		font-weight: 700;
		pointer-events: none;
	}
</style>
