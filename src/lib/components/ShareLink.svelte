<script lang="ts">
	import { t } from '#lib/i18n/t.ts';
	import Icon from './Icon.svelte';
	import QrDialog from './QrDialog.svelte';
	/** Link mit Einmal-Code weitergeben: Teilen-Menü des Handys, sonst Kopieren, QR-Code, WhatsApp, Mail, SMS. */
	let { url, code, text, title }: { url: string; code: string; text: string; title: string } = $props();

	let canShare = $state(false);
	let copied = $state(false);
	let qr = $state<ReturnType<typeof QrDialog>>();
	$effect(() => {
		canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
	});

	let message = $derived(`${text}\n${url}`);

	async function share() {
		try {
			await navigator.share({ title, text, url });
		} catch {
			// abgebrochen – nichts zu tun
		}
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(url);
		} catch {
			// Fallback: Feld markieren
			const el = document.getElementById('share-url') as HTMLInputElement | null;
			el?.select();
			document.execCommand?.('copy');
		}
		copied = true;
		setTimeout(() => (copied = false), 2500);
	}
</script>

<div class="share card">
	<p class="code" aria-label="Code">{code}</p>
	<div class="link-row">
		<input id="share-url" readonly value={url} aria-label="Link" onfocus={(e) => e.currentTarget.select()} />
		<button type="button" class="qr" title={t('qr.show')} aria-label={t('qr.show')} onclick={() => qr?.open()}><Icon name="qr" size={22} /></button>
	</div>
	<div class="buttons">
		{#if canShare}<button type="button" class="primary" onclick={share}>{t('share.share')}</button>{/if}
		<button type="button" class:primary={!canShare} onclick={copy}>{copied ? t('share.copied') : t('share.copy')}</button>
		<a class="button" href="https://wa.me/?text={encodeURIComponent(message)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
		<a class="button" href="mailto:?subject={encodeURIComponent(title)}&body={encodeURIComponent(message)}">{t('share.email')}</a>
		<a class="button" href="sms:?&body={encodeURIComponent(message)}">SMS</a>
	</div>
	<p class="muted small">{t('share.once')}</p>
</div>
<QrDialog bind:this={qr} {url} {title} hint={t('share.scan')} />

<style>
	.share {
		display: grid;
		gap: 0.75rem;
		border-color: var(--accent);
	}
	.link-row {
		display: flex;
		gap: 0.5rem;
	}
	.link-row input {
		flex: 1;
		min-width: 0;
	}
	.qr {
		flex-shrink: 0;
		width: 44px;
		padding: 0;
	}
	.code {
		margin: 0;
		font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
		font-size: 1.5rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--accent);
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.small {
		margin: 0;
		font-size: 0.85rem;
	}
</style>
