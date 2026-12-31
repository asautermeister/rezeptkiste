<script lang="ts">
	import type { Course } from '#lib/course.ts';
	import { courseName } from '#lib/i18n/t.ts';
	import Icon, { type IconName } from './Icon.svelte';

	/** Ersatzbild für Rezepte ohne Foto: Icon nach Gang, damit die Liste nicht aus lauter gleichen Kacheln besteht. */
	let { course, compact = false }: { course: Course | null; compact?: boolean } = $props();

	const ICON: Record<Course, IconName> = {
		hauptgericht: 'pot',
		suppe: 'bowl',
		salat: 'leaf',
		gebaeck: 'cake',
		nachspeise: 'dessert',
		vorspeise: 'plate',
		beilage: 'plate',
		sonstiges: 'plate'
	};
</script>

<div class={['placeholder', { compact }]} aria-hidden="true">
	<span class="disc"><Icon name={course ? ICON[course] : 'plate'} size={compact ? 26 : 38} /></span>
	{#if course && !compact}<span class="label">{courseName(course)}</span>{/if}
</div>

<style>
	.placeholder {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		width: 100%;
		height: 100%;
		color: var(--accent);
		background: var(--accent-soft);
	}
	.disc {
		display: grid;
		place-items: center;
		width: 4.5rem;
		height: 4.5rem;
		border-radius: 50%;
		background: color-mix(in srgb, var(--surface) 55%, transparent);
	}
	.compact .disc {
		width: 3rem;
		height: 3rem;
	}
	.label {
		font-size: 0.7rem;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		opacity: 0.8;
	}
</style>
