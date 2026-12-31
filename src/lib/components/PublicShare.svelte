<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { t } from '#lib/i18n/t.ts';
	import QrDialog from './QrDialog.svelte';

	/**
	 * „Öffentlich teilen“ auf der Rezeptseite: freigeben, danach gleich das Teilen-Menü des Geräts öffnen,
	 * ohne eins das Fenster mit QR-Code und Link. Die Knöpfe dazu stehen in der Leiste der Seite.
	 */
	let {
		id,
		title,
		share,
		review,
		fromWeb
	}: {
		id: number;
		title: string;
		share: { all: boolean; shared: boolean; by: string | null; photos: 'none' | 'dish' | 'all' };
		/** noch nicht geprüft */
		review: boolean;
		/** von einer Webseite übernommen */
		fromWeb: boolean;
	} = $props();

	let asking = $state(false);
	let qr = $state<ReturnType<typeof QrDialog>>();
	let busy = $state(false);
	let failed = $state(false);
	const url = $derived(`${page.url.origin}/oeffentlich/${id}`);
	const isPublic = $derived(share.all || share.shared);

	/** Noch nicht öffentlich: erst nachfragen */
	export function ask() {
		failed = false;
		asking = !asking;
	}

	export function showQr() {
		failed = false;
		qr?.open();
	}

	async function openMenu() {
		if (typeof navigator.share !== 'function') return;
		try {
			await navigator.share({ title, url });
		} catch {
			// abgebrochen oder nicht erlaubt – Link und QR-Code stehen in der Leiste
		}
	}
</script>

{#if asking && !isPublic}
	<form
		class="card panel"
		method="POST"
		action="?/publish"
		{@attach enhance(() => {
			busy = true;
			failed = false;
			return async ({ result, update }) => {
				busy = false;
				if (result.type !== 'success') {
					failed = true;
					return;
				}
				asking = false;
				// Teilen-Menü sofort öffnen: Browser erlauben das nur kurz nach dem Antippen
				await Promise.all([openMenu(), update({ reset: false })]);
				await tick();
				if (typeof navigator.share !== 'function') qr?.open();
			};
		})}
	>
		<strong>{t('pubshare.askTitle')}</strong>
		<ul>
			<li>{t('pubshare.askWhat')}</li>
			<li>{t(share.photos === 'all' ? 'pubshare.photosAll' : share.photos === 'dish' ? 'pubshare.photosDish' : 'pubshare.photosNone')}</li>
			{#if review}<li class="warn">{t('pubshare.askReview')}</li>{/if}
			{#if fromWeb}<li>{t('pubshare.askWeb')}</li>{/if}
		</ul>
		<div class="row">
			<button class="small primary" disabled={busy}>{t('pubshare.confirm')}</button>
			<button type="button" class="small" onclick={() => (asking = false)}>{t('common.cancel')}</button>
		</div>
	</form>
{/if}
{#if failed && !isPublic}<p class="error" role="alert">{t('pubshare.failed')}</p>{/if}

{#if isPublic}
	<QrDialog bind:this={qr} {url} {title} hint={t('pubshare.scan')}>
		<div class="state">
			{#if share.all}<span class="muted">{t('pubshare.allPublic')}</span>
			{:else}
				{#if share.by}<span class="muted">{t('pubshare.by', share.by)}</span>{/if}
				<form
					method="POST"
					action="?/unpublish"
					{@attach enhance(() => {
						failed = false;
						return async ({ result, update }) => {
							if (result.type !== 'success') {
								failed = true;
								return;
							}
							await update({ reset: false });
						};
					})}
				>
					<button class="link underline">{t('pubshare.stop')}</button>
				</form>
			{/if}
			{#if failed}<p class="error" role="alert">{t('pubshare.failed')}</p>{/if}
		</div>
	</QrDialog>
{/if}

<style>
	.panel {
		display: grid;
		gap: 0.6rem;
		margin: 0 0 0.75rem;
	}
	ul {
		margin: 0;
		padding-left: 1.2rem;
	}
	li + li {
		margin-top: 0.25rem;
	}
	.warn {
		font-weight: 600;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.state {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 0 0.75rem;
		font-size: 0.9rem;
	}
	.state span {
		display: inline-block;
	}
	.state span::first-letter {
		text-transform: uppercase;
	}
	.state p {
		flex-basis: 100%;
		margin: 0;
	}
</style>
