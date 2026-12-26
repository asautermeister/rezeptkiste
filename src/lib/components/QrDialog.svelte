<script lang="ts">
	import type { Snippet } from 'svelte';
	import { encode } from 'uqr';
	import { t } from '#lib/i18n/t.ts';

	/**
	 * Fenster zum Weitergeben eines Links: QR-Code, Adresse, Kopieren und Teilen-Menü des Geräts.
	 * Der Code entsteht im Browser, die Adresse geht an keinen fremden Dienst.
	 */
	let { url, title, hint, children }: { url: string; title: string; hint: string; children?: Snippet } = $props();

	const uid = $props.id();
	let dialog = $state<HTMLDialogElement>();
	let address = $state<HTMLElement>();
	let opened = $state(false);
	let canShare = $state(false);
	let copied = $state(false);

	export function open() {
		canShare = typeof navigator.share === 'function';
		opened = true;
		dialog?.showModal();
	}

	// 4 Felder weißer Rand gehören zum Code, sonst finden ihn manche Kameras nicht
	const qr = $derived(opened ? encode(url, { ecc: 'M', border: 4 }) : null);
	const path = $derived(qr?.data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : []))).join(''));

	async function copy() {
		try {
			await navigator.clipboard.writeText(url);
			copied = true;
		} catch {
			// ohne HTTPS gibt es keine Zwischenablage: Adresse markieren und auf dem alten Weg kopieren
			getSelection()?.selectAllChildren(address!);
			copied = document.execCommand?.('copy') ?? false;
		}
		if (copied) setTimeout(() => (copied = false), 2500);
	}

	async function share() {
		try {
			await navigator.share({ title, url });
		} catch {
			// abgebrochen – nichts zu tun
		}
	}
</script>

<!-- Tippen neben das Fenster schließt es, mit der Tastatur geht Esc -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} aria-labelledby="{uid}-title" onclick={(e) => e.target === dialog && dialog?.close()}>
	<div class="box">
		<header>
			<h2 id="{uid}-title">{title}</h2>
			<button type="button" class="close" aria-label={t('common.close')} onclick={() => dialog?.close()}>✕</button>
		</header>
		{#if qr}
			<svg class="code" viewBox="0 0 {qr.size} {qr.size}" shape-rendering="crispEdges" role="img" aria-label={t('qr.alt', url)}>
				<path d={path} />
			</svg>
		{/if}
		<p class="muted">{hint}</p>
		<p class="address" bind:this={address}>{url}</p>
		<div class="actions">
			<button type="button" class="small" class:primary={!canShare} onclick={copy}>{copied ? t('share.copied') : t('share.copy')}</button>
			{#if canShare}<button type="button" class="small primary" onclick={share}>{t('share.share')}</button>{/if}
		</div>
		{@render children?.()}
	</div>
</dialog>

<style>
	dialog {
		margin: auto;
		width: min(22rem, calc(100vw - 2rem));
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
	}
	.box {
		display: grid;
		gap: 0.75rem;
		padding: 0.75rem 1.1rem 1.1rem;
		text-align: center;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		text-align: left;
	}
	h2 {
		min-width: 0;
		margin: 0;
		font-size: 1.2rem;
		line-height: 1.3;
		overflow-wrap: anywhere;
		/* lange Titel kürzen, damit Code und Knöpfe auf kleine Handys passen */
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	.close {
		flex-shrink: 0;
		width: 44px;
		margin-right: -0.7rem;
		padding: 0;
		border-color: transparent;
		background: none;
		font-size: 1.1rem;
	}
	/* immer schwarz auf weiß, auch im dunklen Design: umgekehrte Codes lesen viele Kameras nicht */
	.code {
		display: block;
		width: 100%;
		max-width: 60dvh;
		margin-inline: auto;
		border-radius: 10px;
		background: #fff;
		fill: #000;
	}
	p {
		margin: 0;
		font-size: 0.9rem;
		text-wrap: balance;
	}
	.address {
		overflow-wrap: anywhere;
		user-select: all;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.actions > * {
		flex: 1 1 8rem;
	}
</style>
