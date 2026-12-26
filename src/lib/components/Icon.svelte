<script lang="ts" module>
	/** Schlichte Strich-Icons (24×24, Farbe = currentColor), damit nichts von Emoji-Schriften abhängt. */
	const PATHS = {
		'chevron-left': 'M15 5l-7 7 7 7',
		'chevron-right': 'M9 5l7 7-7 7',
		timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M10 2h4M12 2v3M19 5.5l1.5-1.5',
		grid: 'M3 4h18v16H3zM3 9h7M10 4v16M10 12h6M16 4v16M3 15h7',
		share: 'M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
		qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM19 14h1M14 20h1M18 18h2v2h-2z',
		eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
		'eye-off':
			'M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7c1.9 0 3.6-.6 5-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2',
		// Gänge
		pot: 'M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM2 10h2M20 10h2M9 10V8.5a3 3 0 0 1 6 0V10M9 4.5c0-1 1-1 1-2M14 4.5c0-1 1-1 1-2',
		bowl: 'M3 11h18a9 9 0 0 1-18 0zM9 20h6M8 7c0-1.2 1-1.2 1-2.4M12 7c0-1.2 1-1.2 1-2.4M16 7c0-1.2 1-1.2 1-2.4',
		leaf: 'M5 19C5 10 10 5 20 4c-1 10-6 15-15 15zM5 19l8-8',
		cake: 'M4 21h16M5 21v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M5 16c2.3 0 2.3 1.5 4.7 1.5S12 16 14.3 16s2.4 1.5 4.7 1.5M12 12V8M12 4.5c.8.8.8 2 0 2.5-.8-.5-.8-1.7 0-2.5',
		dessert: 'M5 10h14l-2 5H7zM12 15v5M8.5 20h7M8 10a4 4 0 0 1 8 0M12 4v2',
		plate: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM1.5 4v5a1.5 1.5 0 0 0 3 0V4M3 9.5V20M22.5 20V4c-2 1-2.5 4-2.5 7h2.5'
	} as const;
	export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
	let { name, size = 24, label }: { name: IconName; size?: number | string; label?: string } = $props();
</script>

<svg
	class="icon"
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.8"
	stroke-linecap="round"
	stroke-linejoin="round"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
	focusable="false"
>
	<path d={PATHS[name]} />
</svg>

<style>
	.icon {
		flex-shrink: 0;
		vertical-align: middle;
	}
</style>
