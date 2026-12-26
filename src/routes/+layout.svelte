<script lang="ts">
	import { t } from '#lib/i18n/t.ts';
	import '../app.css';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import TimerBar from '#lib/components/TimerBar.svelte';
	import { initTechie, techie, techieTap } from '#lib/techie.svelte.ts';
	import { onMount } from 'svelte';
	import { DARK_BAR, DEFAULT_THEME, themeColor } from '#lib/themes.ts';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	let menuOpen = $state(false);

	let techieNote = $state('');
	onMount(initTechie);
	$effect(() => {
		if (!techieNote) return;
		const t = setTimeout(() => (techieNote = ''), 4000);
		return () => clearTimeout(t);
	});
	let menu: HTMLElement | undefined = $state();
	afterNavigate(() => (menuOpen = false));

	$effect(() => {
		if (!menuOpen) return;
		const close = (e: Event) => {
			if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menu?.contains(e.target as Node)) menuOpen = false;
		};
		document.addEventListener('click', close);
		document.addEventListener('keydown', close);
		return () => {
			document.removeEventListener('click', close);
			document.removeEventListener('keydown', close);
		};
	});

	// Darstellung nach dem Speichern im Profil (oder nach An-/Abmelden) ohne Neuladen übernehmen;
	// beim ersten Laden setzt sie schon der Server (hooks.server.ts)
	$effect(() => {
		const root = document.documentElement;
		if (data.user) {
			root.dataset.theme = data.user.theme;
			root.dataset.mode = data.user.colorMode;
		} else {
			delete root.dataset.theme;
			delete root.dataset.mode;
		}
	});

	// Öffentliche Seite: ohne App-Kopf und ohne JavaScript, für alle gleich
	let app = $derived(!!data.user && !page.url.pathname.startsWith('/oeffentlich'));
	let initial = $derived(data.user?.name.trim().charAt(0).toUpperCase() || '?');
</script>

<svelte:head>
	<link rel="icon" href="/icon.svg" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	<link rel="manifest" href="/manifest.webmanifest" />
	<!-- Farbe der Browser-Leiste am Handy: Akzent im Hellen, Fläche im Dunkeln -->
	{#if (data.user?.colorMode ?? 'auto') === 'auto'}
		<meta name="theme-color" media="(prefers-color-scheme: light)" content={themeColor(data.user?.theme ?? DEFAULT_THEME)} />
		<meta name="theme-color" media="(prefers-color-scheme: dark)" content={DARK_BAR} />
	{:else}
		<meta name="theme-color" content={data.user?.colorMode === 'dunkel' ? DARK_BAR : themeColor(data.user?.theme ?? DEFAULT_THEME)} />
	{/if}
</svelte:head>

{#if app && data.user}
	<header class="top">
		<a href="/" class="brand">Rezeptkiste</a>
		<nav>
			{#if data.features.wochenplan}
			<a href="/wochenplan" class="button small plan" aria-label={t('nav.plan')} aria-current={page.url.pathname === '/wochenplan' ? 'page' : undefined}
				><span aria-hidden="true">📅</span><span class="plan-label">{t('nav.plan')}</span></a
			>
			{/if}
			<a href="/neu" class="button primary small">{t('nav.newRecipe')}</a>
			<div class="profile" bind:this={menu}>
				<button
					type="button"
					class="avatar"
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					aria-label={t('nav.profileMenu', data.user.name)}
					onclick={() => (menuOpen = !menuOpen)}
				>
					{initial}
				</button>
				{#if menuOpen}
					<div class="menu card" role="menu">
						<div class="me">
							<strong>{data.user.name}</strong>
							<small class="muted">{data.user.role === 'admin' ? t('role.admin') : t('role.member')}</small>
						</div>
						<a href="/profil" role="menuitem">{t('nav.profile')}</a>
						<a href="/einladen" role="menuitem">{t('nav.invite')}</a>
						{#if data.user.role === 'admin'}<a href="/verwaltung" role="menuitem">{t('nav.admin')}</a>{/if}
						<form method="POST" action="/logout">
							<button class="link" role="menuitem">{t('nav.logout')}</button>
						</form>
					</div>
				{/if}
			</div>
		</nav>
	</header>
	{#if page.url.searchParams.has('willkommen')}
		<p class="nudge welcome">{t('nav.welcome', data.user.name)}</p>
	{/if}
	{#if !data.user.ownLogin && page.url.pathname !== '/profil'}
		<p class="nudge">
			{t('nav.sharedPassword')} <a href="/profil#passwort">{t('nav.setOwnPassword')}</a>
		</p>
	{/if}
{/if}

<main>
	{@render children()}
</main>

{#if app}
	<footer class="muted">
		<!-- Verstecktes Extra: fünfmal schnell antippen schaltet den Techie-Modus um -->
		<button type="button" class="version" onclick={() => techieTap() && (techieNote = techie.on ? t('nav.techieOn') : t('nav.techieOff'))}>
			Rezeptkiste {__APP_VERSION__}
		</button>
		{#if techieNote}<span class="techie-note" role="status">{techieNote}</span>{/if}
	</footer>
	<TimerBar report={data.reportTimers} />
{/if}

<style>
	footer {
		text-align: center;
		font-size: 0.8rem;
		padding: 1.5rem 1rem 2rem;
	}
	.version {
		all: unset;
		cursor: default;
		-webkit-tap-highlight-color: transparent;
		user-select: none;
	}
	.techie-note {
		display: block;
		margin-top: 0.3rem;
	}
	.top {
		position: sticky;
		top: 0;
		z-index: 10;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.6rem 1rem;
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.brand {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		font-family: var(--serif);
		font-size: 1.35rem;
		font-weight: 700;
		color: var(--accent);
		text-decoration: none;
	}
	nav {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	nav .button {
		white-space: nowrap;
	}
	.plan {
		gap: 0.35rem;
	}
	/* schmale Handys: Wochenplan nur als Symbol */
	@media (max-width: 479px) {
		.plan-label {
			display: none;
		}
	}
	.profile {
		position: relative;
	}
	.avatar {
		width: 44px;
		min-height: 44px;
		height: 44px;
		padding: 0;
		border-radius: 50%;
		background: var(--accent-soft);
		border-color: var(--accent-soft);
		color: var(--accent);
		font-family: var(--serif);
		font-size: 1.1rem;
	}
	.avatar[aria-expanded='true'] {
		border-color: var(--accent);
	}
	.menu {
		position: absolute;
		right: 0;
		top: calc(100% + 8px);
		min-width: 220px;
		padding: 0.4rem;
		display: grid;
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.15);
		z-index: 20;
	}
	.me {
		display: grid;
		padding: 0.5rem 0.75rem 0.6rem;
		border-bottom: 1px solid var(--border);
		margin-bottom: 0.3rem;
	}
	.menu a,
	.menu button {
		display: block;
		width: 100%;
		text-align: left;
		padding: 0.6rem 0.75rem;
		min-height: 44px;
		border-radius: 6px;
		color: var(--text);
		text-decoration: none;
		font-weight: 400;
		justify-content: flex-start;
	}
	.menu a:hover,
	.menu button:hover {
		background: var(--accent-soft);
	}
	.nudge {
		margin: 0;
		padding: 0.5rem 1rem;
		text-align: center;
		background: var(--warn-bg);
		color: var(--warn-text);
		font-size: 0.92rem;
	}
	.welcome {
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}
	.nudge a {
		color: inherit;
		font-weight: 600;
	}
	@media (max-width: 480px) {
		.top {
			padding: 0.5rem 0.75rem;
			gap: 0.5rem;
		}
		.brand {
			font-size: 1.15rem;
		}
		nav {
			gap: 0.5rem;
		}
	}
	main {
		max-width: 1100px;
		margin: 0 auto;
		padding: 1rem;
	}
</style>
