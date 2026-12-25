<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { t } from '#lib/i18n/t.ts';

	/**
	 * „Öffentlich teilen“ auf der Rezeptseite: freigeben, danach gleich das Teilen-Menü des Geräts öffnen.
	 * Ohne Teilen-Menü (oder wenn man es abbricht) bleibt der Link zum Kopieren stehen.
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
	let showLink = $state(false);
	let busy = $state(false);
	let copied = $state(false);
	let failed = $state(false);
	const url = $derived(`${page.url.origin}/oeffentlich/${id}`);
	const isPublic = $derived(share.all || share.shared);

	/** Vom Knopf in der Leiste: schon öffentlich → teilen, sonst erst nachfragen */
	export function start() {
		failed = false;
		if (isPublic) return openMenu();
		asking = !asking;
	}

	async function openMenu() {
		showLink = true;
		if (typeof navigator.share !== 'function') return;
		try {
			await navigator.share({ title, url });
		} catch {
			// abgebrochen oder nicht erlaubt – der Link steht da
		}
	}

	async function copy(e: MouseEvent) {
		const input = (e.currentTarget as HTMLElement).parentElement!.querySelector('input')!;
		try {
			await navigator.clipboard.writeText(url);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// ohne HTTPS gibt es keine Zwischenablage: markieren, damit man selbst kopieren kann
			input.select();
		}
	}
</script>

{#if asking && !isPublic}
	<form
		class="card panel"
		method="POST"
		action="?/publish"
		use:enhance={() => {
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
			};
		}}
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
{#if failed}<p class="error" role="alert">{t('pubshare.failed')}</p>{/if}

{#if share.shared || (share.all && showLink)}
	<div class="public">
		<p>
			<span aria-hidden="true">🌍</span>
			<a href="/oeffentlich/{id}">{t('pubshare.isPublic')}</a>
			{#if share.all}<span class="muted">· {t('pubshare.allPublic')}</span>
			{:else if share.by}<span class="muted">· {t('pubshare.by', share.by)}</span>{/if}
		</p>
		{#if !share.all}
			<form
				method="POST"
				action="?/unpublish"
				use:enhance={() => {
					failed = false;
					return async ({ result, update }) => {
						if (result.type !== 'success') {
							failed = true;
							return;
						}
						showLink = false;
						await update({ reset: false });
					};
				}}
			>
				<button class="link underline">{t('pubshare.stop')}</button>
			</form>
		{/if}
		{#if showLink}
			<div class="row copy">
				<input readonly value={url} aria-label={t('pubshare.link')} onfocus={(e) => e.currentTarget.select()} />
				<button type="button" class="small" onclick={copy}>{copied ? t('plan.copied') : t('pubshare.copy')}</button>
			</div>
		{/if}
	</div>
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
	.public {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.75rem;
		margin: 0 0 0.5rem;
		font-size: 0.95rem;
	}
	.public p {
		margin: 0;
	}
	.public .link {
		padding-inline: 0;
	}
	.copy {
		flex-basis: 100%;
	}
	.copy input {
		flex: 1 1 12rem;
		min-width: 0;
		max-width: 28rem;
	}
</style>
