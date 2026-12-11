<script lang="ts">
	/** Link mit Einmal-Code weitergeben: Teilen-Menü des Handys, sonst Kopieren, WhatsApp, Mail, SMS. */
	let { url, code, text, title }: { url: string; code: string; text: string; title: string } = $props();

	let canShare = $state(false);
	let copied = $state(false);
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
	<input id="share-url" readonly value={url} aria-label="Link" onfocus={(e) => e.currentTarget.select()} />
	<div class="buttons">
		{#if canShare}<button type="button" class="primary" onclick={share}>Teilen …</button>{/if}
		<button type="button" class:primary={!canShare} onclick={copy}>{copied ? '✓ Kopiert' : 'Link kopieren'}</button>
		<a class="button" href="https://wa.me/?text={encodeURIComponent(message)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
		<a class="button" href="mailto:?subject={encodeURIComponent(title)}&body={encodeURIComponent(message)}">E-Mail</a>
		<a class="button" href="sms:?&body={encodeURIComponent(message)}">SMS</a>
	</div>
	<p class="muted small">Der Link funktioniert genau einmal. Wer ihn hat, kann ihn einlösen – also nur direkt an die Person schicken.</p>
</div>

<style>
	.share {
		display: grid;
		gap: 0.75rem;
		border-color: var(--accent);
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
