<script lang="ts">
	import PasswordInput from '#lib/components/PasswordInput.svelte';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Mein Profil · Rezeptkiste</title></svelte:head>

<h1>Mein Profil</h1>
<p class="muted">
	{data.role === 'admin' ? 'Admin' : 'Mitglied'} · dabei seit {new Date(data.created + 'Z').toLocaleDateString('de-DE')} ·
	<a href="/?erfasst={encodeURIComponent(data.name)}">{data.recipeCount} {data.recipeCount === 1 ? 'Rezept' : 'Rezepte'} erfasst</a>
</p>

<div class="cards">
	<form method="POST" action="?/password" class="card stack" id="passwort">
		<h2>{data.hasPassword ? 'Passwort ändern' : 'Eigenes Passwort festlegen'}</h2>
		{#if !data.hasPassword && data.oidcLinked}
			<p class="muted small">Du meldest dich über {data.oidc ?? 'PocketID'} an. Ein Passwort brauchst du nur, wenn du dich auch ohne anmelden willst.</p>
		{:else if !data.hasPassword}
			<p class="notice">
				Du meldest dich noch mit dem gemeinsamen Familien-Passwort an. Mit einem eigenen Passwort gehört der Name „{data.name}“ nur
				dir – und du bleibst angemeldet, wenn das gemeinsame Passwort abgeschaltet wird.
			</p>
		{:else}
			<label>Bisheriges Passwort <PasswordInput name="current" required autocomplete="current-password" /></label>
		{/if}
		<input type="text" name="username" value={data.name} autocomplete="username" hidden />
		<label>
			Neues Passwort
			<PasswordInput name="password" required minlength={data.minPassword} autocomplete="new-password" />
			<small class="muted">mindestens {data.minPassword} Zeichen; andere Geräte werden danach abgemeldet</small>
		</label>
		<label>Neues Passwort wiederholen <PasswordInput name="confirm" required minlength={data.minPassword} autocomplete="new-password" /></label>
		{#if form?.pwError}<p class="error" role="alert">{form.pwError}</p>{/if}
		{#if form?.pwOk}<p class="ok" role="status">✓ Passwort gespeichert.{#if form.nowAdmin}{' '}Als erstes Konto bist du jetzt Admin.{/if}</p>{/if}
		<button class="primary">Passwort speichern</button>
	</form>

	{#if data.oidc}
		<div class="card stack" id="pocketid">
			<h2>{data.oidc}</h2>
			{#if data.oidcLinked}
				<p class="muted small">Dein Konto ist mit {data.oidc} verknüpft – du kannst dich dort mit einem Klick anmelden.</p>
				{#if data.hasPassword}
					<form method="POST" action="?/unlinkOidc" onsubmit={(e) => !confirm(`Verknüpfung mit ${data.oidc} lösen?`) && e.preventDefault()}>
						<button>Verknüpfung lösen</button>
					</form>
				{/if}
			{:else}
				<p class="muted small">Verknüpfe dein Konto, dann meldest du dich künftig über {data.oidc} an. Deine Rezepte bleiben bei „{data.name}“.</p>
				<!-- Link statt Formular: die Weiterleitung zum Anbieter verträgt sich so mit der CSP -->
				<a class="button" href="/login/oidc?verknuepfen=1" data-sveltekit-reload>Mit {data.oidc} verknüpfen</a>
			{/if}
			{#if data.oidcStatus === 'ok'}<p class="ok" role="status">✓ Verknüpft.</p>{/if}
			{#if data.oidcStatus === 'vergeben'}<p class="error" role="alert">Dieses {data.oidc}-Konto gehört schon zu einem anderen Namen in der Rezeptkiste.</p>{/if}
			{#if data.oidcStatus === 'fehler'}<p class="error" role="alert">Das hat nicht geklappt. Bitte noch einmal versuchen.</p>{/if}
			{#if form?.oidcError}<p class="error" role="alert">{form.oidcError}</p>{/if}
			{#if form?.oidcUnlinked}<p class="ok" role="status">✓ Verknüpfung gelöst.</p>{/if}
		</div>
	{/if}

	<form method="POST" action="?/name" class="card stack">
		<h2>Name</h2>
		<label>So sehen dich die anderen <input name="name" value={data.name} required maxlength="40" /></label>
		<p class="muted small">Damit meldest du dich auch an. Bei deinen Rezepten wird der Name mitgeändert.</p>
		{#if form?.nameError}<p class="error" role="alert">{form.nameError}</p>{/if}
		{#if form?.nameOk}<p class="ok" role="status">✓ Name geändert.</p>{/if}
		<button>Name speichern</button>
	</form>

	<form method="POST" action="?/others" class="card stack">
		<h2>Angemeldete Geräte</h2>
		<p class="muted small">Handy verloren oder an einem fremden Rechner angemeldet? Hier meldest du alle anderen Geräte ab – dieses bleibt angemeldet.</p>
		{#if form?.othersOk}<p class="ok" role="status">✓ Alle anderen Geräte sind abgemeldet.</p>{/if}
		<button>Andere Geräte abmelden</button>
	</form>
</div>

<style>
	.cards {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
		align-items: start;
	}
	.stack {
		display: grid;
		gap: 0.9rem;
	}
	.stack h2 {
		margin: 0;
		font-size: 1.25rem;
	}
	.stack p {
		margin: 0;
	}
	.stack button,
	.stack .button {
		justify-self: start;
	}
	.small,
	label small {
		font-size: 0.88rem;
		font-weight: 400;
	}
	.ok {
		color: var(--ok);
		font-weight: 600;
	}
</style>
