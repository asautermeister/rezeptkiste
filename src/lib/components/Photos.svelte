<script lang="ts">
	import { t } from '#lib/i18n/t.ts';
	import Icon from './Icon.svelte';
	interface Photo {
		id: number;
		page: string | null;
		mime?: string;
	}
	let { photos: all, size = 'thumb' }: { photos: Photo[]; size?: 'thumb' | 'view' } = $props();
	// PDFs haben keine Vorschaubilder: Sie stehen als Link daneben und kommen nicht in die Großansicht
	const photos = $derived(all.filter((p) => p.mime !== 'application/pdf'));
	const pdfs = $derived(all.filter((p) => p.mime === 'application/pdf'));
	let dialog: HTMLDialogElement;
	let current = $state(0);

	function open(i: number) {
		current = i;
		dialog.showModal();
	}
</script>

{#if all.length}
	<ul class={['photos', { large: size === 'view' }]}>
		{#each photos as p, i (p.id)}
			<li>
				<button type="button" onclick={() => open(i)} aria-label={t('photos.enlarge', i + 1)}>
					<img src="/foto/{p.id}/{size}" alt={t('photos.photo', i + 1)} loading="lazy" />
				</button>
			</li>
		{/each}
		{#each pdfs as p, i (p.id)}
			<li>
				<a class="pdf" href="/foto/{p.id}/orig" target="_blank" rel="noopener" aria-label={t('photos.openPdf', i + 1)}>
					<span class="badge">PDF</span>
					<span class="label">{t('photos.open')}</span>
				</a>
			</li>
		{/each}
	</ul>
{/if}

<dialog bind:this={dialog} onclick={(e) => e.target === dialog && dialog.close()}>
	{#if photos[current]}
		<div class="bar">
			<span>{t('photos.counter', current + 1, photos.length)}</span>
			<span class="actions">
				{#if photos.length > 1}
					<button type="button" class="small" aria-label={t('photos.prev')} onclick={() => (current = (current + photos.length - 1) % photos.length)}><Icon name="chevron-left" size={20} /></button>
					<button type="button" class="small" aria-label={t('photos.next')} onclick={() => (current = (current + 1) % photos.length)}><Icon name="chevron-right" size={20} /></button>
				{/if}
				<a class="button small" href="/foto/{photos[current].id}/orig" target="_blank" rel="noopener">{t('recipe.original')}</a>
				<button type="button" class="small" onclick={() => dialog.close()}>{t('common.close')}</button>
			</span>
		</div>
		<img src="/foto/{photos[current].id}/view" alt={t('photos.photo', current + 1)} />
	{/if}
</dialog>

<style>
	.photos {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.photos button {
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 8px;
		overflow: hidden;
		min-height: 0;
		background: none;
	}
	.photos img {
		width: 96px;
		height: 128px;
		object-fit: cover;
	}
	.pdf {
		width: 96px;
		height: 128px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
		text-decoration: none;
	}
	.pdf .badge {
		font-weight: 700;
		font-size: 1.1rem;
		padding: 0.3rem 0.5rem;
		border-radius: 6px;
		background: var(--accent);
		color: var(--accent-contrast);
	}
	.pdf .label {
		font-size: 0.85rem;
		text-decoration: underline;
	}
	.large .pdf {
		width: 100%;
		height: auto;
		flex-direction: row;
		padding: 0.75rem;
	}
	.large {
		display: grid;
		gap: 0.75rem;
	}
	.large button {
		width: 100%;
	}
	.large img {
		width: 100%;
		height: auto;
	}
	dialog {
		padding: 0;
		border: none;
		background: var(--surface);
		color: var(--text);
		max-width: 100vw;
		max-height: 100vh;
		width: min(100vw, 1100px);
		border-radius: var(--radius);
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.8);
	}
	dialog img {
		width: 100%;
		max-height: calc(100vh - 70px);
		object-fit: contain;
	}
	.bar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem;
		flex-wrap: wrap;
	}
	.actions {
		display: flex;
		gap: 0.4rem;
	}
</style>
