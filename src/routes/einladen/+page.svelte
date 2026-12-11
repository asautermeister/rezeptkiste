<script lang="ts">
	import ShareLink from '#lib/components/ShareLink.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const date = (s: string) => new Date(s + 'Z').toLocaleDateString('de-DE');
</script>

<svelte:head><title>Jemanden einladen · Rezeptkiste</title></svelte:head>

<h1>Jemanden einladen</h1>

{#if form?.created}
	<section class="stack">
		<p>
			Einladung{#if form.created.name}&nbsp;für <strong>{form.created.name}</strong>{/if} erstellt – gültig {data.days} Tage.
			{#if form.created.linked}Die bisherigen Rezepte von {form.created.name} gehören danach zu diesem Konto.{/if}
		</p>
		<ShareLink
			url={form.created.url}
			code={form.created.code}
			title="Einladung zur Rezeptkiste"
			text="Hallo{form.created.name ? ` ${form.created.name}` : ''}! Hier ist deine Einladung zu unseren Familienrezepten in der Rezeptkiste. Einfach öffnen und ein Passwort festlegen:"
		/>
		<p><a href="/einladen">Weitere Einladung erstellen</a></p>
	</section>
{:else}
	<form method="POST" action="?/create" class="card stack">
		<p class="muted">
			Du bekommst einen Link mit Einmal-Code, den du per WhatsApp, Mail oder SMS weitergibst. Wer ihn öffnet, wählt ein
			Passwort und ist dabei.
		</p>
		<label>
			Name (optional)
			<input name="name" maxlength="40" list="legacy" value={form?.name ?? ''} placeholder="z. B. Tante Erna" autocomplete="off" />
		</label>
		{#if data.legacyNames.length}
			<datalist id="legacy">{#each data.legacyNames as n}<option value={n}></option>{/each}</datalist>
			<p class="muted small">
				Bisher ohne eigenes Konto: {data.legacyNames.join(', ')}. Wählst du einen dieser Namen, übernimmt das neue Konto dessen Rezepte.
			</p>
		{/if}
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
		<button class="primary">Einladungslink erstellen</button>
	</form>
{/if}

{#if data.invites.length}
	<h2>Deine Einladungen</h2>
	<ul class="list">
		{#each data.invites as i (i.id)}
			<li class="card">
				<div>
					<strong>{i.person_name ?? i.name ?? 'ohne Namen'}</strong>
					<span class="badge {i.status === 'offen' ? 'review' : ''}">{i.status}</span>
					<div class="muted small">
						erstellt {date(i.created_at)}{#if i.status === 'eingelöst'}{' '}· eingelöst von {i.used_by}{:else if i.status === 'offen'}{' '}· gültig bis {date(i.expires_at)}{/if}
					</div>
				</div>
				{#if i.status === 'offen'}
					<form method="POST" action="?/revoke">
						<input type="hidden" name="id" value={i.id} />
						<button class="small">Zurückziehen</button>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
	<p class="muted small">Den Link einer offenen Einladung kann man nicht nochmal anzeigen – im Zweifel zurückziehen und neu erstellen.</p>
{/if}

<style>
	.stack {
		display: grid;
		gap: 1rem;
	}
	.stack p {
		margin: 0;
	}
	.stack button {
		justify-self: start;
	}
	.small {
		font-size: 0.88rem;
	}
	h2 {
		margin-top: 2rem;
	}
	.list {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 0.5rem;
	}
	.list li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
	}
</style>
