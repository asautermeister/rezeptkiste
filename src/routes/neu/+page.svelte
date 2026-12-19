<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let previews = $state<{ url: string; name: string; pdf: boolean }[]>([]);
	let busy = $state(false);
	let linkBusy = $state(false);
	let input: HTMLInputElement;
	// DataTransfer gibt es nur im Browser – erst bei Bedarf anlegen
	let files: DataTransfer | null = null;

	function addFiles(list: File[]) {
		files ??= new DataTransfer();
		for (const f of list) {
			files.items.add(f);
			const pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
			previews.push({ url: URL.createObjectURL(f), name: f.name, pdf });
		}
		input.files = files.files;
	}

	/** „2 Fotos“, „1 PDF“, „1 Foto, 1 PDF“ */
	function countLabel(list: { pdf: boolean }[]) {
		const pdfs = list.filter((p) => p.pdf).length;
		const pics = list.length - pdfs;
		return [pics ? `${pics} ${pics === 1 ? 'Foto' : 'Fotos'}` : null, pdfs ? `${pdfs} PDF` : null].filter(Boolean).join(', ');
	}

	function remove(i: number) {
		const next = new DataTransfer();
		[...(files?.files ?? [])].forEach((f, j) => j !== i && next.items.add(f));
		files = next;
		URL.revokeObjectURL(previews[i].url);
		previews.splice(i, 1);
		input.files = files.files;
	}
</script>

<svelte:head><title>Neues Rezept · Rezeptkiste</title></svelte:head>

<h1>Neues Rezept</h1>

{#snippet linkCard()}
	<form
		method="POST"
		class="card stack link"
		use:enhance={() => {
			linkBusy = true;
			return async ({ update }) => {
				await update({ reset: false });
				linkBusy = false;
			};
		}}
	>
		<h2>Von einer Webseite</h2>
		<label>
			Link zum Rezept
			<input
				name="url"
				type="url"
				inputmode="url"
				placeholder="https://www.chefkoch.de/rezepte/…"
				value={form?.link ?? data.sharedUrl}
				autocomplete="off"
			/>
		</label>
		{#if form?.linkError}<p class="error" role="alert">{form.linkError}</p>{/if}
		<details open={data.pasteOpen || !!form?.pasted || (!!form && 'pasteOpen' in form)}>
			<summary>Seite gesperrt? Rezepttext einfügen</summary>
			<p class="muted hint">
				Manche Seiten (z. B. REWE) lassen keinen automatischen Abruf zu. Dann auf der Seite Zutaten und
				Zubereitung markieren, kopieren und hier einfügen. Der Link oben bleibt als Quelle erhalten.
			</p>
			<label>
				Rezepttext
				<textarea name="text" rows="8" placeholder="Zutaten … Zubereitung …" value={form?.pasted ?? data.sharedText}></textarea>
			</label>
		</details>
		<button class="primary" type="submit" disabled={linkBusy}>{linkBusy ? 'Wird übernommen …' : 'Rezept übernehmen'}</button>
		<p class="muted hint" aria-live="polite">
			{linkBusy
				? 'Die KI liest das Rezept – das dauert meist unter einer Minute. Bitte die Seite so lange offen lassen.'
				: 'Zutaten, Schritte und Bild werden von der Seite übernommen und zum Prüfen vorgelegt. Auch Links auf PDFs gehen.'}
		</p>
	</form>
{/snippet}

{#if data.sharedUrl}{@render linkCard()}{/if}

<form
	method="POST"
	enctype="multipart/form-data"
	use:enhance={() => {
		busy = true;
		return async ({ update }) => {
			await update();
			busy = false;
		};
	}}
>
	<div class="card stack">
		<h2>Vom Foto oder PDF</h2>
		<p class="muted hint">
			Fotografiere die Rezeptseite möglichst gerade und gut ausgeleuchtet. Geht ein Rezept über mehrere Seiten,
			füge einfach mehrere Fotos hinzu. Stehen mehrere Rezepte auf einer Seite, werden sie getrennt erkannt.
			PDFs (auch eingescannte) gehen ebenfalls, bis 12 MB und 50 Seiten.
		</p>

		<input
			bind:this={input}
			id="photos"
			name="photos"
			type="file"
			accept="image/*,application/pdf,.pdf"
			multiple
			class="visually-hidden"
			onchange={(e) => {
				const picked = [...(e.currentTarget.files ?? [])];
				if (files) e.currentTarget.files = files.files; // bisherige Auswahl wiederherstellen
				addFiles(picked);
			}}
		/>
		<input
			id="camera"
			type="file"
			accept="image/*"
			capture="environment"
			class="visually-hidden"
			onchange={(e) => {
				addFiles([...(e.currentTarget.files ?? [])]);
				e.currentTarget.value = '';
			}}
		/>

		<div class="pick">
			<label for="camera" class="button" class:primary={previews.length === 0}>
				📷 {previews.length ? 'Weiteres Foto' : 'Foto aufnehmen'}
			</label>
			<label for="photos" class="button">🖼 Foto oder PDF wählen</label>
		</div>

		{#if previews.length}
			<ul class="previews">
				{#each previews as p, i (p.url)}
					<li>
						{#if p.pdf}
							<span class="pdf" title={p.name}><b>PDF</b><small>{p.name}</small></span>
						{:else}
							<img src={p.url} alt="Foto {i + 1}" />
						{/if}
						<button type="button" class="small" onclick={() => remove(i)} aria-label="{p.pdf ? 'PDF' : 'Foto'} {i + 1} entfernen">✕</button>
					</li>
				{/each}
			</ul>
		{/if}

		<details>
			<summary>Herkunft und Quelle angeben (optional)</summary>
			<label class="origin">Rezept von <input name="origin" list="origins" maxlength="100" placeholder="z. B. Oma Hilde" /></label>
			<datalist id="origins">{#each data.origins as o}<option value={o}></option>{/each}</datalist>
			<div class="row">
				<label>Kochbuch / Quelle <input name="source" placeholder="z. B. Omas Karteikasten" /></label>
				<label class="page">Seite <input name="page" inputmode="numeric" /></label>
			</div>
		</details>

		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}

		{#if previews.length}
			<button class="primary submit" type="submit" disabled={busy}>
				{busy ? 'Wird hochgeladen …' : `Rezept erkennen (${countLabel(previews)})`}
			</button>
		{/if}
	</div>
</form>

{#if !data.sharedUrl}{@render linkCard()}{/if}

<form method="POST" class="manual">
	<input type="hidden" name="manual" value="1" />
	<button class="link underline" type="submit">Oder ohne Vorlage von Hand eintippen</button>
</form>

<style>
	.stack {
		display: grid;
		gap: 1rem;
	}
	.pick {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
	}
	.pick label {
		font-weight: 600;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}
	.previews {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
		gap: 0.6rem;
	}
	.previews li {
		position: relative;
	}
	.previews img {
		aspect-ratio: 3 / 4;
		object-fit: cover;
		border-radius: 8px;
		width: 100%;
	}
	.previews .pdf {
		aspect-ratio: 3 / 4;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		padding: 0.5rem;
		text-align: center;
		overflow: hidden;
	}
	.previews .pdf b {
		padding: 0.3rem 0.5rem;
		border-radius: 6px;
		background: var(--accent);
		color: var(--accent-contrast);
	}
	.previews .pdf small {
		font-size: 0.75rem;
		color: var(--muted);
		word-break: break-all;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.previews button {
		position: absolute;
		top: 4px;
		right: 4px;
		min-height: 32px;
		padding: 0 0.6rem;
	}
	.row {
		display: grid;
		grid-template-columns: 1fr 6rem;
		gap: 0.6rem;
		margin-top: 0.6rem;
	}
	.origin {
		margin-top: 0.6rem;
	}
	.link {
		margin: 1rem 0;
	}
	.card h2 {
		margin: 0;
		font-size: 1.2rem;
	}
	.link button {
		justify-self: start;
	}
	.hint {
		margin: 0;
		font-size: 0.9rem;
	}
	summary {
		font-weight: 600;
	}
	.link details .hint {
		margin: 0.5rem 0;
	}
	.manual {
		margin-top: 1rem;
		text-align: center;
	}
	.manual button {
		min-height: 44px;
	}
</style>
