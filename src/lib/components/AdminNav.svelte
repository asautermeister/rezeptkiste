<script lang="ts">
	import { t, uiLang } from '#lib/i18n/t.ts';
	import { page } from '$app/state';
	import { settingSections } from '#lib/i18n/settings.ts';

	/**
	 * Navigation der Verwaltung: am Rechner als Seitenleiste („side“), auf der Übersicht als Liste („list“).
	 * Abschnitte ausgeschalteter Funktionen fehlen.
	 */
	let {
		hidden,
		current,
		variant = 'side',
		badges,
		status = {}
	}: {
		hidden: string[];
		current: string;
		variant?: 'side' | 'list';
		/** Seitenleiste: Zahl der Probleme bzw. offenen Aufgaben */
		badges?: { problems: number; classify: number; translate: number };
		/** Liste: kurzer Stand je Adresse */
		status?: Record<string, string>;
	} = $props();

	type Item = { href: string; label: string };
	let groups = $derived.by(() => {
		const sections = settingSections(uiLang());
		const sec = (id: string, label?: string): Item[] =>
			hidden.includes(id) ? [] : [{ href: `/verwaltung/einstellungen/${id}`, label: label ?? sections.find((s) => s.id === id)?.title ?? id }];
		return [
			{ label: null, items: variant === 'side' ? [{ href: '/verwaltung', label: t('admin.overview') }] : [] },
			{ label: t('admin.groupAccess'), items: [{ href: '/verwaltung/personen', label: t('admin.people') }, ...sec('anmeldung')] },
			{ label: t('admin.groupRecipes'), items: [...sec('funktionen'), ...sec('erkennung'), ...sec('sprachen')] },
			{ label: t('admin.groupExtras'), items: [...sec('oeffentlich', t('admin.navPublic')), ...sec('mealie', 'Mealie'), ...(page.data.features?.api ? [{ href: '/verwaltung/schnittstelle', label: t('api.title') }] : [])] },
			{ label: t('admin.groupOps'), items: [{ href: '/verwaltung/daten', label: t('admin.data') }, ...sec('nachtbackup'), { href: '/verwaltung/system', label: t('admin.system') }] }
		].filter((g) => g.items.length);
	});
	/** offene Aufgaben je Bereich */
	let tasks = $derived<Record<string, number>>({
		'/verwaltung/daten': badges?.classify ?? 0,
		'/verwaltung/einstellungen/sprachen': badges?.translate ?? 0
	});
	const isCurrent = (href: string) => (href === '/verwaltung' ? current === href : current === href || current.startsWith(href + '/'));
</script>

<nav class={variant} aria-label={t('admin.areas')}>
	{#each groups as g, i (i)}
		{#if g.label}<h2 class="group">{g.label}</h2>{/if}
		<ul>
			{#each g.items as item (item.href)}
				<li>
					<a href={item.href} aria-current={isCurrent(item.href) ? 'page' : undefined}>
						{#if variant === 'list'}
							<span class="text"><span class="label">{item.label}</span>{#if status[item.href]}<span class="status">{status[item.href]}</span>{/if}</span>
							<span class="chev" aria-hidden="true">›</span>
						{:else}
							{item.label}
							{#if item.href === '/verwaltung' && badges?.problems}
								<span class="count problem"><span aria-hidden="true">{badges.problems}</span><span class="sr">{t('admin.problems', badges.problems)}</span></span>
							{:else if tasks[item.href]}
								<span class="count"><span aria-hidden="true">{tasks[item.href]}</span><span class="sr">{t('admin.tasks', tasks[item.href])}</span></span>
							{/if}
						{/if}
					</a>
				</li>
			{/each}
		</ul>
	{/each}
</nav>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.group {
		margin: 1rem 0.6rem 0.25rem;
		font-family: var(--sans);
		font-size: 0.75rem;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.side a {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		min-height: 40px;
		padding: 0.3rem 0.6rem;
		border-radius: 8px;
		color: var(--text);
		text-decoration: none;
	}
	.side a:hover {
		background: var(--accent-soft);
	}
	.side a[aria-current='page'] {
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}
	.list .group {
		margin: 1.25rem 0.25rem 0.4rem;
	}
	.list ul {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		overflow: hidden;
	}
	.list li + li {
		border-top: 1px solid var(--border);
	}
	.list a {
		display: flex;
		justify-content: space-between;
		align-items: center;
		min-height: 48px;
		padding: 0.5rem 1rem;
		color: var(--text);
		text-decoration: none;
	}
	.list a:hover {
		background: var(--accent-soft);
	}
	.count {
		position: relative;
		min-width: 1.4rem;
		padding: 0.1rem 0.4rem;
		border-radius: 999px;
		background: var(--warn-text);
		color: var(--warn-bg);
		font-size: 0.75rem;
		font-weight: 700;
		text-align: center;
	}
	.count.problem {
		background: var(--danger);
		color: var(--surface);
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.text {
		display: grid;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.status {
		font-size: 0.86rem;
		color: var(--muted);
	}
	.chev {
		color: var(--muted);
		font-size: 1.2rem;
	}
	/* Am Rechner als Kacheln */
	@media (min-width: 800px) {
		.list ul {
			display: grid;
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: 0.75rem;
			background: none;
			border: 0;
			overflow: visible;
		}
		.list li,
		.list li + li {
			border: 1px solid var(--border);
			border-radius: var(--radius);
			background: var(--surface);
			overflow: hidden;
		}
		.list a {
			height: 100%;
			padding: 0.75rem 0.9rem;
			align-items: flex-start;
		}
		.list .label {
			font-weight: 600;
		}
		.list .chev {
			display: none;
		}
	}
</style>
