<script lang="ts">
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Anmelden · Rezeptkiste</title></svelte:head>

<div class="login">
	<div class="card">
		<h1>Rezeptkiste</h1>
		<p class="muted">Unsere Familienrezepte. Bitte melde dich an.</p>
		<form method="POST">
			<!-- Name ist zugleich der Benutzername -->
			<label>
				Dein Name
				<input name="name" autocomplete="username" required maxlength="40" value={form?.name ?? ''} placeholder="z. B. Anna" />
			</label>
			<label>
				Passwort
				<input name="password" type="password" autocomplete="current-password" required />
			</label>
			{#if data.shared}
				<p class="muted hint">Noch kein eigenes Konto? Dann das gemeinsame Familien-Passwort verwenden.</p>
			{/if}
			{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
			<button class="primary" type="submit">Anmelden</button>
		</form>
	</div>
</div>

<style>
	.login {
		min-height: 80vh;
		display: grid;
		place-items: center;
	}
	.card {
		width: min(100%, 380px);
	}
	h1 {
		margin-top: 0;
	}
	form {
		display: grid;
		gap: 1rem;
	}
	.hint {
		margin: -0.4rem 0 0;
		font-size: 0.9rem;
	}
</style>
