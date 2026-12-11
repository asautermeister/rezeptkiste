<script lang="ts">
	import Icon from './Icon.svelte';
	interface Photo {
		id: number;
		page: string | null;
	}
	let { photos, size = 'thumb' }: { photos: Photo[]; size?: 'thumb' | 'view' } = $props();
	let dialog: HTMLDialogElement;
	let current = $state(0);

	function open(i: number) {
		current = i;
		dialog.showModal();
	}
</script>

{#if photos.length}
	<ul class="photos" class:large={size === 'view'}>
		{#each photos as p, i (p.id)}
			<li>
				<button type="button" onclick={() => open(i)} aria-label="Originalfoto {i + 1} vergrößern">
					<img src="/foto/{p.id}/{size}" alt="Originalfoto {i + 1}" loading="lazy" />
				</button>
			</li>
		{/each}
	</ul>
{/if}

<dialog bind:this={dialog} onclick={(e) => e.target === dialog && dialog.close()}>
	{#if photos[current]}
		<div class="bar">
			<span>Foto {current + 1} / {photos.length}</span>
			<span class="actions">
				{#if photos.length > 1}
					<button type="button" class="small" aria-label="Vorheriges Foto" onclick={() => (current = (current + photos.length - 1) % photos.length)}><Icon name="chevron-left" size={20} /></button>
					<button type="button" class="small" aria-label="Nächstes Foto" onclick={() => (current = (current + 1) % photos.length)}><Icon name="chevron-right" size={20} /></button>
				{/if}
				<a class="button small" href="/foto/{photos[current].id}/orig" target="_blank" rel="noopener">Original</a>
				<button type="button" class="small" onclick={() => dialog.close()}>Schließen</button>
			</span>
		</div>
		<img src="/foto/{photos[current].id}/view" alt="Originalfoto {current + 1}" />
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
