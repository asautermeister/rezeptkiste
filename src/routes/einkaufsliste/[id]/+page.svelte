<script lang="ts">
	import { enhance } from '$app/forms';
	import { Copier } from '#lib/copy.svelte.ts';
	import { t } from '#lib/i18n/t.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const l = $derived(data.list);
	const open = $derived(l.items.filter((i) => !i.done).length);

	const copier = new Copier();
	const copyList = () =>
		copier.copy(
			l.items
				.filter((i) => !i.done)
				.map((i) => `- ${i.text}`)
				.join('\n')
		);
</script>

<svelte:head><title>{l.title} · Rezeptkiste</title></svelte:head>

<p class="back"><a href="/einkaufsliste">← {t('shop.title')}</a></p>
<h1>{l.title}</h1>
<p class="muted">{t('shop.openOf', open, l.items.length)}</p>

<section class="card">
	{#if l.items.length}
		<ul class="items">
			{#each l.items as i (i.id)}
				<li class={{ done: i.done }}>
					<form method="POST" action="?/toggle" {@attach enhance()} class="toggle">
						<input type="hidden" name="item" value={i.id} />
						<input type="hidden" name="done" value={i.done ? '0' : '1'} />
						<label>
							<input type="checkbox" checked={!!i.done} onchange={(e) => e.currentTarget.form?.requestSubmit()} />
							<span>
								{i.text}
								{#if i.note}<small class="muted">{t('plan.forRecipes', i.note)}</small>{/if}
							</span>
						</label>
					</form>
					<form method="POST" action="?/remove" {@attach enhance()}>
						<input type="hidden" name="item" value={i.id} />
						<button class="link remove" aria-label={t('shop.removeItem', i.text)} title={t('shop.removeItem', i.text)}>✕</button>
					</form>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">{t('shop.emptyList')}</p>
	{/if}

	<form method="POST" action="?/add" {@attach enhance()} class="add">
		<input name="text" maxlength="200" placeholder={t('shop.addPlaceholder')} aria-label={t('shop.addPlaceholder')} autocomplete="off" />
		<button class="small">{t('shop.add')}</button>
	</form>
	{#if form?.shopError}<p class="error" role="alert">{form.shopError}</p>{/if}
</section>

<div class="actions">
	<button type="button" class="small" onclick={copyList} disabled={!open}>{copier.label(t('plan.copy'))}</button>
	<form method="POST" action="?/delete" onsubmit={(e) => !confirm(t('shop.deleteConfirm')) && e.preventDefault()}>
		<button class="small danger">{t('shop.delete')}</button>
	</form>
</div>

<style>
	.back {
		margin: 0 0 0.5rem;
	}
	h1 {
		margin-bottom: 0.25rem;
	}
	ul {
		list-style: none;
		padding: 0;
		margin: 0;
	}
	.items li {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		border-bottom: 1px solid var(--border);
	}
	.items li:last-child {
		border-bottom: 0;
	}
	.toggle {
		flex: 1;
	}
	.toggle label {
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
		padding: 0.55rem 0;
		font-weight: 400;
		cursor: pointer;
	}
	.toggle input[type='checkbox'] {
		width: 1.3rem;
		min-height: 1.3rem;
		height: 1.3rem;
		margin-top: 0.1rem;
		flex: none;
		accent-color: var(--accent);
	}
	small {
		display: block;
		font-size: 0.8rem;
	}
	.done span {
		text-decoration: line-through;
		color: var(--muted);
	}
	.remove {
		padding: 0.55rem;
		color: var(--muted);
		text-decoration: none;
	}
	.remove:hover {
		color: var(--danger);
	}
	.add {
		display: flex;
		gap: 0.5rem;
		margin-top: 0.75rem;
	}
	.add input {
		flex: 1;
		min-width: 0;
	}
	.actions {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		margin-top: 0.75rem;
	}
</style>
