<script lang="ts">
	import '../app.css';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import TimerBar from '#lib/components/TimerBar.svelte';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	let menuOpen = $state(false);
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

	let initial = $derived(data.user?.name.trim().charAt(0).toUpperCase() || '?');
</script>

<svelte:head>
	<link rel="icon" href="/icon.svg" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	<link rel="manifest" href="/manifest.webmanifest" />
	<meta name="theme-color" content="#8a4b2a" />
</svelte:head>

{#if data.user}
	<header class="top">
		<a href="/" class="brand">Rezeptkiste</a>
		<nav>
			<a href="/neu" class="button primary small">+ Rezept</a>
			<div class="profile" bind:this={menu}>
				<button
					type="button"
					class="avatar"
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					aria-label="Profilmenü ({data.user.name})"
					onclick={() => (menuOpen = !menuOpen)}
				>
					{initial}
				</button>
				{#if menuOpen}
					<div class="menu card" role="menu">
						<div class="me">
							<strong>{data.user.name}</strong>
							<small class="muted">{data.user.role === 'admin' ? 'Admin' : 'Mitglied'}</small>
						</div>
						<a href="/profil" role="menuitem">Mein Profil</a>
						<a href="/einladen" role="menuitem">Jemanden einladen</a>
						{#if data.user.role === 'admin'}<a href="/verwaltung" role="menuitem">Verwaltung</a>{/if}
						<form method="POST" action="/logout">
							<button class="link" role="menuitem">Abmelden</button>
						</form>
					</div>
				{/if}
			</div>
		</nav>
	</header>
	{#if page.url.searchParams.has('willkommen')}
		<p class="nudge welcome">Willkommen in der Rezeptkiste, {data.user.name}!</p>
	{/if}
	{#if !data.user.ownLogin && page.url.pathname !== '/profil'}
		<p class="nudge">
			Du nutzt noch das gemeinsame Passwort. <a href="/profil#passwort">Eigenes Passwort festlegen</a>
		</p>
	{/if}
{/if}

<main>
	{@render children()}
</main>

{#if data.user}<TimerBar />{/if}

<style>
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
