<script lang="ts">
	import { onMount } from 'svelte';
	import { Copier } from '#lib/copy.svelte.ts';
	import { t } from '#lib/i18n/t.ts';

	/**
	 * Hinweis auf den Seiten vor der Anmeldung: ORIGIN passt nicht zur Adresse im Browser, der CSRF-Schutz
	 * lehnt dann jedes Formular ab („Cross-site POST …“). Geprüft wird mit einer echten Anfrage – so
	 * verrät der Server seine eingestellte Adresse nicht, und auch ein Proxy dazwischen zählt mit.
	 */
	let { setup = false }: { /** Ersteinrichtung: eine „gewohnte Adresse“ gibt es noch nicht */ setup?: boolean } = $props();

	let origin = $state<string | null>(null);
	const copier = new Copier();
	let line = $derived(`ORIGIN=${origin}`);
	let input = $state<HTMLInputElement>();

	onMount(async () => {
		try {
			const res = await fetch('/adresse', { method: 'POST', body: '', headers: { 'Content-Type': 'text/plain' }, redirect: 'manual' });
			if (res.status === 403 && (await res.text()).startsWith('Cross-site')) origin = location.origin;
		} catch {
			// offline o. ä. – kein Hinweis
		}
	});

	async function copy() {
		if (!(await copier.copy(line))) input?.select();
	}
</script>

{#if origin}
	<section class="notice" role="alert">
		<h2>{t('origin.title')}</h2>
		<p>{t('origin.why', origin)}{#if !setup}{' '}{t('origin.users')}{/if}</p>
		<p>{setup ? t('origin.setup') : t('origin.admin')}</p>
		<div class="copy">
			<input bind:this={input} readonly value={line} aria-label="ORIGIN" onfocus={(e) => e.currentTarget.select()} />
			<button type="button" onclick={copy}>{copier.label(t('origin.copy'))}</button>
		</div>
	</section>
{/if}

<style>
	section {
		margin: 0 auto 1rem;
		max-width: 32rem;
		overflow-wrap: anywhere;
	}
	h2 {
		margin: 0 0 0.4rem;
		font-size: 1.1rem;
		color: inherit;
	}
	p {
		margin: 0 0 0.6rem;
	}
	.copy {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.copy input {
		flex: 1 1 14rem;
		min-width: 0;
		font-family: ui-monospace, monospace;
		font-size: 1rem;
	}
</style>
