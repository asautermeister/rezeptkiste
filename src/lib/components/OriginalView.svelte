<script lang="ts">
	import Icon from './Icon.svelte';
	import Photos from './Photos.svelte';

	/**
	 * Originalfotos beim Prüfen eines Rezepts. Am Rechner (breit, mit Maus) steht das Foto
	 * auf Bildschirmhöhe fest, während rechts das Formular scrollt; eine Lupe folgt der Maus
	 * und zeigt den Ausschnitt in voller Auflösung. Sonst die normale Fotoliste.
	 */
	interface Photo {
		id: number;
		page: string | null;
		mime?: string;
	}
	let { photos: all }: { photos: Photo[] } = $props();
	// Lupe und Großansicht nur für Fotos; PDFs stehen als Link darunter
	const photos = $derived(all.filter((p) => p.mime !== 'application/pdf'));
	const pdfs = $derived(all.filter((p) => p.mime === 'application/pdf'));

	let wide = $state(false);
	$effect(() => {
		const mq = matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)');
		const update = () => (wide = mq.matches);
		update();
		mq.addEventListener('change', update);
		return () => mq.removeEventListener('change', update);
	});

	const LENS_W = 460;
	const LENS_H = 240;
	const MIN_ZOOM = 1.5;
	const MAX_ZOOM = 6;

	let current = $state(0);
	let img = $state<HTMLImageElement>();
	// left/top: Lage der Lupe (im Bildschirm gehalten); x/y: Mauspunkt darin; fx/fy: Stelle im Foto (0–1)
	let lens = $state<{ left: number; top: number; x: number; y: number; fx: number; fy: number; w: number; h: number } | null>(
		null
	);
	// Lupe zeigt das Original in voller Auflösung; Formate, die der Browser nicht kann (HEIC), über die Ansichtsgröße
	let lensSrc = $state<'orig' | 'view'>('orig');
	let zoom = $state<number | null>(null); // null = automatisch: etwa Originalpixel, mindestens doppelt
	let natural = $state(0);

	const photo = $derived(photos[Math.min(current, photos.length - 1)]);
	const factor = $derived.by(() => {
		if (zoom) return zoom;
		if (!lens || !natural) return 3;
		return Math.min(MAX_ZOOM, Math.max(2, natural / lens.w));
	});

	function show(i: number) {
		current = (i + photos.length) % photos.length;
		lens = null;
		lensSrc = 'orig';
		natural = 0;
	}

	function move(e: PointerEvent) {
		if (e.pointerType !== 'mouse' || !img) return;
		const r = img.getBoundingClientRect();
		const fx = (e.clientX - r.left) / r.width;
		const fy = (e.clientY - r.top) / r.height;
		if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return (lens = null);
		// zentriert auf die Maus, aber ganz im Fenster und unter der Kopfleiste
		const left = Math.min(Math.max(e.clientX - LENS_W / 2, 8), innerWidth - LENS_W - 8);
		const top = Math.min(Math.max(e.clientY - LENS_H / 2, 72), innerHeight - LENS_H - 8);
		lens = { left, top, x: e.clientX - left, y: e.clientY - top, fx, fy, w: r.width, h: r.height };
	}

	// Mausrad über dem Foto ändert die Vergrößerung (statt die Seite zu scrollen)
	$effect(() => {
		const el = img;
		if (!el) return;
		const onWheel = (e: WheelEvent) => {
			if (!lens) return;
			e.preventDefault();
			const next = factor * (e.deltaY < 0 ? 1.2 : 1 / 1.2);
			zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
		};
		el.addEventListener('wheel', onWheel, { passive: false });
		return () => el.removeEventListener('wheel', onWheel);
	});
</script>

{#if wide && photo}
	<div class="viewer">
		{#if photos.length > 1}
			<div class="nav">
				<button type="button" class="small" aria-label="Vorheriges Foto" onclick={() => show(current - 1)}>
					<Icon name="chevron-left" size={20} />
				</button>
				<span>Foto {current + 1} / {photos.length}</span>
				<button type="button" class="small" aria-label="Nächstes Foto" onclick={() => show(current + 1)}>
					<Icon name="chevron-right" size={20} />
				</button>
			</div>
		{/if}
		<div class="frame">
			<img
				bind:this={img}
				src="/foto/{photo.id}/view"
				alt="Originalfoto {current + 1}"
				onpointermove={move}
				onpointerleave={() => (lens = null)}
			/>
		</div>
		<p class="muted hint">
			Maus aufs Foto: Lupe · Mausrad: stärker/schwächer ·
			<a href="/foto/{photo.id}/orig" target="_blank" rel="noopener">in voller Größe öffnen</a>
		</p>
		{#each pdfs as p, i (p.id)}
			<p><a href="/foto/{p.id}/orig" target="_blank" rel="noopener">PDF-Vorlage {pdfs.length > 1 ? i + 1 : ''} öffnen</a></p>
		{/each}
	</div>

	{#if lens}
		<div
			class="lens"
			aria-hidden="true"
			style:left="{lens.left}px"
			style:top="{lens.top}px"
			style:width="{LENS_W}px"
			style:height="{LENS_H}px"
		>
			<img
				src="/foto/{photo.id}/{lensSrc}"
				alt=""
				onload={(e) => (natural = (e.currentTarget as HTMLImageElement).naturalWidth)}
				onerror={() => (lensSrc = 'view')}
				style:width="{lens.w * factor}px"
				style:height="{lens.h * factor}px"
				style:left="{lens.x - lens.fx * lens.w * factor}px"
				style:top="{lens.y - lens.fy * lens.h * factor}px"
			/>
		</div>
	{/if}
{:else}
	<Photos photos={all} size="view" />
{/if}

<style>
	.viewer {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		flex: 1;
		min-height: 0;
	}
	.nav {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.frame {
		display: flex;
		align-items: flex-start;
		justify-content: center;
	}
	.frame img {
		display: block;
		max-width: 100%;
		/* Kopfleiste, Überschrift, Blättern und Hinweis abziehen */
		max-height: calc(100vh - 240px);
		width: auto;
		height: auto;
		border: 1px solid var(--border);
		border-radius: 8px;
		cursor: crosshair;
	}
	.hint {
		margin: 0;
		font-size: 0.85rem;
	}
	.lens {
		position: fixed;
		z-index: 50;
		overflow: hidden;
		pointer-events: none;
		border: 2px solid var(--accent);
		border-radius: 10px;
		background: var(--surface);
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.35);
	}
	.lens img {
		position: absolute;
		max-width: none;
	}
</style>
