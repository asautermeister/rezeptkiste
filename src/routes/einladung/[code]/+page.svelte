<script lang="ts">
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{data.state === 'ok' && data.kind === 'reset' ? 'Neues Passwort' : 'Einladung'} · Rezeptkiste</title></svelte:head>

<div class="center">
	<div class="card">
		<h1>Rezeptkiste</h1>
		{#if data.state === 'ok'}
			{#if data.kind === 'reset'}
				<p>Lege ein neues Passwort für <strong>{data.fixedName}</strong> fest. Danach bist du angemeldet; andere Geräte werden abgemeldet.</p>
			{:else}
				<p>
					{#if data.invitedBy}<strong>{data.invitedBy}</strong> lädt dich zu unseren Familienrezepten ein.{:else}Du bist zu unseren Familienrezepten eingeladen.{/if}
					Wähle deinen Namen und ein Passwort – das brauchst du künftig zum Anmelden.
				</p>
			{/if}
			{#if data.loggedInAs}
				<p class="notice small">Du bist gerade als {data.loggedInAs} angemeldet. Nach dem Einlösen bist du mit dem neuen Konto angemeldet.</p>
			{/if}
			<form method="POST">
				{#if data.fixedName}
					<label>Name <input value={data.fixedName} disabled /></label>
				{:else}
					<label>
						Dein Name
						<input name="name" required maxlength="40" autocomplete="username" value={form?.name ?? data.suggestedName ?? ''} placeholder="so sehen dich die anderen" />
					</label>
				{/if}
				<label>
					Passwort
					<input name="password" type="password" required minlength={data.minPassword} autocomplete="new-password" />
					<small class="muted">mindestens {data.minPassword} Zeichen</small>
				</label>
				<label>
					Passwort wiederholen
					<input name="confirm" type="password" required minlength={data.minPassword} autocomplete="new-password" />
				</label>
				{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
				<button class="primary" type="submit">{data.kind === 'reset' ? 'Passwort speichern' : 'Konto anlegen'}</button>
			</form>
		{:else if data.state === 'limit'}
			<p class="error">Zu viele Versuche. Bitte in 15 Minuten erneut probieren.</p>
		{:else}
			<p>Dieser Link ist ungültig, abgelaufen oder wurde schon benutzt.</p>
			<p class="muted">Bitte die Person, die dich eingeladen hat, um einen neuen Link.</p>
			<a class="button" href={data.loggedIn ? '/' : '/login'}>{data.loggedIn ? 'Zur Rezeptkiste' : 'Zur Anmeldung'}</a>
		{/if}
	</div>
</div>

<style>
	.center {
		min-height: 80vh;
		display: grid;
		place-items: center;
	}
	.card {
		width: min(100%, 420px);
	}
	h1 {
		margin-top: 0;
	}
	form {
		display: grid;
		gap: 1rem;
	}
	label small {
		font-weight: 400;
	}
	.small {
		font-size: 0.9rem;
	}
</style>
