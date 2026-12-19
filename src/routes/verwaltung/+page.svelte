<script lang="ts">
	import ShareLink from '#lib/components/ShareLink.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const date = (s: string | null) => (s ? new Date(s + 'Z').toLocaleDateString('de-DE') : '–');
	let withoutPassword = $derived(data.accounts.filter((a) => !a.has_password && !a.disabled).length);
</script>

<svelte:head><title>Verwaltung · Rezeptkiste</title></svelte:head>

<h1>Verwaltung</h1>

{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}

{#if form?.created}
	<section class="stack created">
		<h2>{form.created.kind === 'reset' ? `Passwort-Reset für ${form.created.name}` : `Einladung für ${form.created.name}`}</h2>
		<p class="muted">
			{form.created.kind === 'reset'
				? `Mit diesem Link legt ${form.created.name} ein neues Passwort fest (gültig ${form.created.days} Tage). Ältere Reset-Links verfallen.`
				: `${form.created.name} hat noch kein eigenes Passwort. Mit diesem Link wird eins festgelegt; die bisherigen Rezepte bleiben bei ${form.created.name} (gültig ${form.created.days} Tage).`}
		</p>
		<ShareLink
			url={form.created.url}
			code={form.created.code}
			title={form.created.kind === 'reset' ? 'Neues Passwort für die Rezeptkiste' : 'Einladung zur Rezeptkiste'}
			text={form.created.kind === 'reset'
				? `Hallo ${form.created.name}! Hier kannst du ein neues Passwort für die Rezeptkiste festlegen:`
				: `Hallo ${form.created.name}! Hier ist dein Zugang zur Rezeptkiste – einfach öffnen und ein Passwort festlegen:`}
		/>
	</section>
{/if}

<section>
	<h2>Personen</h2>
	<ul class="people">
		{#each data.accounts as a (a.id)}
			<li class="card" class:off={a.disabled}>
				<div class="who">
					<strong>{a.name}</strong>
					{#if a.role === 'admin'}<span class="badge">Admin</span>{/if}
					{#if a.disabled}<span class="badge error">gesperrt</span>{:else if !a.has_password}<span class="badge processing">kein eigenes Passwort</span>{/if}
					{#if a.has_oidc}<span class="badge">PocketID</span>{/if}
					{#if a.id === data.me}<span class="muted">(du)</span>{/if}
					<div class="muted small">
						{a.recipes} {a.recipes === 1 ? 'Rezept' : 'Rezepte'} · zuletzt da {date(a.last_seen_at)}
					</div>
				</div>
				<div class="actions">
					{#if !a.disabled}
						<form method="POST" action="?/code">
							<input type="hidden" name="id" value={a.id} />
							<button class="small">{a.has_password ? 'Passwort-Reset' : 'Einladen'}</button>
						</form>
					{/if}
					{#if a.has_password && !a.disabled}
						<form method="POST" action="?/role">
							<input type="hidden" name="id" value={a.id} />
							<button class="small">{a.role === 'admin' ? 'Admin entziehen' : 'Zum Admin machen'}</button>
						</form>
					{/if}
					{#if a.id !== data.me}
						<form method="POST" action="?/disable" onsubmit={(e) => !a.disabled && !confirm(`${a.name} sperren? Alle Sitzungen werden sofort beendet.`) && e.preventDefault()}>
							<input type="hidden" name="id" value={a.id} />
							<button class="small" class:danger={!a.disabled}>{a.disabled ? 'Entsperren' : 'Sperren'}</button>
						</form>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
	<p><a class="button" href="/einladen">+ Neue Person einladen</a></p>
</section>

<section class="card stack">
	<h2>Gemeinsames Familien-Passwort</h2>
	{#if data.shared}
		<p>
			Ist noch <strong>aktiv</strong>: Wer es kennt, kann sich mit jedem Namen anmelden, der noch kein eigenes Passwort hat.
			{#if withoutPassword}Noch {withoutPassword} {withoutPassword === 1 ? 'Person nutzt' : 'Personen nutzen'} es – lade sie vorher über „Einladen“ ein.{/if}
		</p>
		<form method="POST" action="?/shared" onsubmit={(e) => !confirm('Gemeinsames Passwort abschalten? Wer kein eigenes Passwort hat, wird abgemeldet.') && e.preventDefault()}>
			<input type="hidden" name="on" value="0" />
			<button class="danger">Abschalten</button>
		</form>
	{:else}
		<p>Ist <strong>abgeschaltet</strong>. Anmelden geht nur noch mit eigenem Passwort.</p>
		<form method="POST" action="?/shared">
			<input type="hidden" name="on" value="1" />
			<button>Wieder einschalten</button>
		</form>
	{/if}
</section>

<section class="card stack">
	<h2>Gang und Kategorien</h2>
	<p>
		Kategorien kommen aus einer festen Liste in Gruppen (Ernährung, Küche, Hauptzutat, Art, Anlass). Neue Rezepte
		bekommen sie bei der Erkennung zusammen mit dem Gang. Ältere Rezepte kann die KI nachträglich einordnen – nur
		Titel, Zutaten und Zubereitung, ohne Fotos. Freie Schlagwörter bleiben dabei erhalten, ein schon gesetzter Gang
		auch. Korrigieren geht jederzeit beim Bearbeiten.
	</p>
	{#if data.classifying}
		<p class="muted"><strong>Läuft gerade …</strong> Seite später neu laden.</p>
	{:else if data.toClassify}
		<form method="POST" action="?/classify">
			<button>{data.toClassify} {data.toClassify === 1 ? 'Rezept' : 'Rezepte'} neu einordnen</button>
		</form>
		{#if data.classifyError}<p class="error">Letzter Versuch fehlgeschlagen: {data.classifyError}</p>{/if}
	{:else}
		<p class="muted">Alle Rezepte sind eingeordnet. ✓</p>
	{/if}
</section>

{#if data.invites.length}
	<section>
		<h2>Einladungen und Reset-Links</h2>
		<ul class="people">
			{#each data.invites as i (i.id)}
				<li class="card">
					<div class="who">
						<strong>{i.person_name ?? i.name ?? 'ohne Namen'}</strong>
						<span class="badge {i.status === 'offen' ? 'processing' : ''}">{i.kind === 'reset' ? 'Reset' : 'Einladung'} · {i.status}</span>
						<div class="muted small">
							von {i.created_by ?? '–'} am {date(i.created_at)}{#if i.used_by}{' '}· eingelöst von {i.used_by}{:else if i.status === 'offen'}{' '}· gültig bis {date(i.expires_at)}{/if}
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
	</section>
{/if}

<style>
	section {
		margin-bottom: 2rem;
	}
	.stack {
		display: grid;
		gap: 0.75rem;
	}
	.stack h2,
	.stack p {
		margin: 0;
	}
	.stack form button {
		justify-self: start;
	}
	.people {
		list-style: none;
		padding: 0;
		margin: 0 0 1rem;
		display: grid;
		gap: 0.5rem;
	}
	.people li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.6rem 1rem;
		padding: 0.75rem 1rem;
	}
	.off {
		opacity: 0.65;
	}
	.who strong {
		margin-right: 0.35rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.small {
		font-size: 0.88rem;
	}
</style>
