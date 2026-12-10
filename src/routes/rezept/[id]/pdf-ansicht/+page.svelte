<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import { downloadFile, fetchPdf, isStandalone, shareOrDownload } from '#lib/pdf-share.ts';
	import type { PageProps } from './$types';

	/**
	 * PDF innerhalb der App anzeigen (pdf.js). Der Browser-eigene PDF-Betrachter hat in der installierten
	 * App keine Zurück-Taste – man käme nur durch Beenden der App wieder heraus.
	 */
	let { data }: PageProps = $props();

	let src = $derived(`/rezept/${data.id}/pdf${page.url.search}`);
	let pagesEl: HTMLDivElement | undefined = $state();
	let status = $state<'loading' | 'ready' | 'error'>('loading');
	let file: File | null = null;
	let busy = $state(false);
	let standalone = $state(true);

	// Zurück: Verlauf, wenn man von der Rezeptseite kam (dann bleibt auch deren Zustand), sonst Link
	let fromRecipe = $state(false);
	afterNavigate(({ from }) => (fromRecipe = from?.route.id === '/rezept/[id]'));
	function back(e: MouseEvent) {
		if (!fromRecipe) return;
		e.preventDefault();
		history.back();
	}

	async function getFile() {
		file ??= await fetchPdf(src, data.title);
		return file;
	}

	$effect(() => {
		standalone = isStandalone();
		const url = src;
		let cancelled = false;
		let resizeTimer: ReturnType<typeof setTimeout> | undefined;
		let pdf: import('pdfjs-dist').PDFDocumentProxy | undefined;
		let task: import('pdfjs-dist').PDFDocumentLoadingTask | undefined;

		async function render() {
			if (!pdf || !pagesEl) return;
			const width = pagesEl.clientWidth;
			const dpr = Math.min(window.devicePixelRatio || 1, 3);
			const canvases: HTMLCanvasElement[] = [];
			for (let n = 1; n <= pdf.numPages; n++) {
				const p = await pdf.getPage(n);
				const base = p.getViewport({ scale: 1 });
				const viewport = p.getViewport({ scale: (width / base.width) * dpr });
				const canvas = document.createElement('canvas');
				canvas.width = Math.floor(viewport.width);
				canvas.height = Math.floor(viewport.height);
				canvas.setAttribute('role', 'img');
				canvas.setAttribute('aria-label', `Seite ${n} von ${pdf.numPages}`);
				await p.render({ canvas, viewport }).promise;
				if (cancelled) return;
				canvases.push(canvas);
			}
			pagesEl.replaceChildren(...canvases);
		}

		(async () => {
			try {
				file = null;
				status = 'loading';
				const [pdfjs, worker] = await Promise.all([
					import('pdfjs-dist/legacy/build/pdf.mjs'),
					import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
				]);
				pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
				const bytes = new Uint8Array(await (await getFile()).arrayBuffer());
				task = pdfjs.getDocument({ data: bytes });
				pdf = await task.promise;
				if (cancelled) return;
				await render();
				if (!cancelled) status = 'ready';
			} catch (err) {
				console.warn('PDF-Ansicht:', err);
				if (!cancelled) status = 'error';
			}
		})();

		const onResize = () => {
			clearTimeout(resizeTimer);
			resizeTimer = setTimeout(render, 250);
		};
		window.addEventListener('resize', onResize);
		return () => {
			cancelled = true;
			clearTimeout(resizeTimer);
			window.removeEventListener('resize', onResize);
			void task?.destroy();
		};
	});

	async function share() {
		busy = true;
		try {
			await shareOrDownload(await getFile(), data.title);
		} finally {
			busy = false;
		}
	}
	async function save() {
		downloadFile(await getFile());
	}
</script>

<svelte:head><title>PDF: {data.title} · Rezeptkiste</title></svelte:head>

<div class="bar">
	<a class="back" href="/rezept/{data.id}" onclick={back}><Icon name="chevron-left" size={20} />Zurück</a>
	<div class="actions">
		<button type="button" class="small" onclick={share} disabled={busy}><Icon name="share" size={18} />Teilen</button>
		<button type="button" class="small" onclick={save}>Speichern</button>
		{#if !standalone}<a class="button small" href={src} target="_blank" rel="noopener">Drucken</a>{/if}
	</div>
</div>

{#if status === 'loading'}<p class="muted center">PDF wird erstellt …</p>{/if}
{#if status === 'error'}
	<p class="error center" role="alert">
		Das PDF lässt sich hier nicht anzeigen. Über „Teilen“ oder „Speichern“ geht es trotzdem.
	</p>
{/if}
<div class="pages" bind:this={pagesEl}></div>

<style>
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.75rem;
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 0.15rem;
		min-height: 44px;
		margin-left: -0.35rem;
		padding-right: 0.5rem;
		color: var(--accent);
		font-weight: 600;
		text-decoration: none;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
	}
	.center {
		text-align: center;
		margin: 2rem 0;
	}
	.pages {
		display: grid;
		gap: 1rem;
		max-width: 52rem;
		margin: 0 auto;
	}
	.pages :global(canvas) {
		display: block;
		width: 100%;
		height: auto;
		background: #fff;
		border-radius: 4px;
		box-shadow: 0 1px 6px rgb(0 0 0 / 0.15);
	}
</style>
