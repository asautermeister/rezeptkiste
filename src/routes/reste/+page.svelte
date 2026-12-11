<script lang="ts">
	import Placeholder from '#lib/components/Placeholder.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Restekiste · Rezeptkiste</title></svelte:head>

<h1>Restekiste</h1>
<p class="muted intro">Was ist noch da? Die Rezeptkiste sucht passende Rezepte aus eurer Sammlung.</p>

<form class="card ask" data-sveltekit-reset="false" data-sveltekit-replacestate>
	<label>
		Ich habe noch …
		<input
			name="z"
			value={data.text}
			placeholder="z. B. Eier, Zucchini, Reste Sahne"
			autocomplete="off"
			enterkeyhint="search"
		/>
	</label>
	<label class="check">
		<input type="checkbox" name="basis" value="1" checked={data.assumeStaples} onchange={(e) => e.currentTarget.form?.requestSubmit()} />
		<span>Grundzutaten sind da <small class="muted">({data.staples.join(', ')})</small></span>
	</label>
	<button class="primary">Rezepte finden</button>
</form>

{#if data.have.length}
	{#if data.matches.length}
		<p class="muted">
			{data.matches.length}
			{data.matches.length === 1 ? 'Rezept passt' : 'Rezepte passen'} zu
			{data.have.join(', ')} – die besten zuerst.
		</p>
		<ul class="results">
			{#each data.matches as m (m.id)}
				<li>
					<a href="/rezept/{m.id}" class="result card">
						{#if m.thumb_photo_id}
							<img src="/foto/{m.thumb_photo_id}/thumb" alt="" loading="lazy" />
						{:else}
							<div class="placeholder"><Placeholder course={m.course} compact /></div>
						{/if}
						<div>
							<strong>{m.title}</strong>
							<p class="have">✓ {m.have.join(', ')}</p>
							{#if m.missing.length}
								<p class="missing">Fehlt: {m.missing.join(', ')}</p>
							{:else}
								<p class="all">Alles da!</p>
							{/if}
							{#if m.staples.length}<p class="muted pantry">Aus dem Vorrat: {m.staples.join(', ')}</p>{/if}
						</div>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="card">Kein Rezept in der Kiste verwendet {data.have.join(', ')}. Vielleicht anders geschrieben?</p>
	{/if}
{:else if data.total === 0}
	<p class="muted">Noch keine Rezepte in der Kiste.</p>
{/if}

<style>
	h1 {
		margin-bottom: 0.25rem;
	}
	.intro {
		margin-top: 0;
	}
	.ask {
		display: grid;
		gap: 0.75rem;
		margin-bottom: 1.25rem;
	}
	.check {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		font-weight: 400;
	}
	.check input {
		width: 1.2rem;
		min-height: 1.2rem;
		height: 1.2rem;
		margin-top: 0.15rem;
		flex: none;
		accent-color: var(--accent);
	}
	.ask button {
		justify-self: start;
	}
	.results {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 0.75rem;
	}
	.result {
		display: grid;
		grid-template-columns: 96px 1fr;
		gap: 0.9rem;
		align-items: start;
		padding: 0.75rem;
		color: inherit;
		text-decoration: none;
	}
	.result:hover {
		border-color: var(--accent);
	}
	.result img,
	.placeholder {
		width: 96px;
		aspect-ratio: 1;
		object-fit: cover;
		border-radius: 8px;
		background: var(--accent-soft);
	}
	.placeholder {
		overflow: hidden;
	}
	strong {
		font-family: var(--serif);
		font-size: 1.1rem;
	}
	.result p {
		margin: 0.2rem 0 0;
	}
	.have {
		color: var(--ok);
	}
	.missing {
		color: var(--text);
	}
	.all {
		font-weight: 600;
		color: var(--ok);
	}
	.pantry {
		font-size: 0.85rem;
	}
</style>
