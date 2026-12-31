<script lang="ts">
	import { page } from '$app/state';
	import { t } from '#lib/i18n/t.ts';
	import AdminNav from '#lib/components/AdminNav.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	// In der Ersteinrichtung nur die Schritte zeigen, ohne Navigation
	let setup = $derived(page.url.searchParams.has('einrichtung'));
	let overview = $derived(page.url.pathname === '/verwaltung');
</script>

<div class={['admin', { setup }]}>
	{#if !setup}
		<aside><AdminNav hidden={data.hiddenSections} current={page.url.pathname} badges={data.badges} /></aside>
	{/if}
	<div class="content">
		{#if !setup && !overview}<a class="back" href="/verwaltung">‹ {t('nav.admin')}</a>{/if}
		{@render children()}
	</div>
</div>

<style>
	.admin {
		display: grid;
		grid-template-columns: 13rem minmax(0, 1fr);
		gap: 2rem;
		align-items: start;
	}
	.admin.setup {
		grid-template-columns: minmax(0, 1fr);
	}
	aside {
		position: sticky;
		top: 1rem;
	}
	.content {
		max-width: 48rem;
	}
	.admin:not(.setup) .content :global(h1) {
		margin: 0.25rem 0 1rem;
	}
	.back {
		display: none;
		align-items: center;
		min-height: 44px;
		color: var(--accent);
		font-weight: 600;
		text-decoration: none;
	}
	@media (max-width: 799px) {
		.admin {
			grid-template-columns: minmax(0, 1fr);
			gap: 0;
		}
		aside {
			display: none;
		}
		.back {
			display: inline-flex;
		}
	}
</style>
