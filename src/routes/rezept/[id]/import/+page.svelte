<script lang="ts">
	import { t, uiLang, uiLocale } from '#lib/i18n/t.ts';
	import { langLabel, unitLang } from '#lib/languages.ts';
	import { formatQty, unitLabel } from '#lib/units.ts';
	import type { PageProps } from './$types';

	/** Das Rezept, wie es importiert wurde – nur zum Nachsehen, bearbeitet wird das Original */
	let { data }: PageProps = $props();
	let v = $derived(data.version);
	let lg = $derived(unitLang(v.lang));

	/** Wortlaut der Vorlage; fehlt er, aus Menge, Einheit und Zutat zusammengesetzt */
	function line(i: (typeof v.ingredients)[number]) {
		if (i.original) return i.original;
		const max = i.qty_max !== null ? `–${formatQty(i.qty_max, lg)}` : '';
		const amount = `${formatQty(i.qty, lg)}${max} ${unitLabel(i.unit, i.qty_max ?? i.qty, lg)}`.trim();
		return [amount, i.item].filter(Boolean).join(' ') + (i.note ? `, ${i.note}` : '');
	}
	const newGroup = (n: number) => (v.ingredients[n].group ?? '') !== (v.ingredients[n - 1]?.group ?? '');
</script>

<svelte:head><title>{t('import.title')}: {v.title}</title></svelte:head>

<p><a class="back" href="/rezept/{data.id}">‹ {t('common.back')}</a></p>
<h1>{t('import.title')}</h1>
<p class="notice">{t('import.intro')}</p>
<p class="muted">
	{t('import.meta', new Date(v.imported_at + 'Z').toLocaleDateString(uiLocale()), langLabel(v.lang))}
	{#if data.source_url}<br /><a href={data.source_url} target="_blank" rel="noopener noreferrer">{data.source_url}</a>{/if}
	{#if data.photos}<br />{t('import.photos')}{/if}
</p>

<article class="card" lang={v.lang}>
	<h2>{v.title}</h2>
	{#if v.description}<p>{v.description}</p>{/if}
	{#if v.servings_qty}<p class="muted">{formatQty(v.servings_qty, lg)} {v.servings_unit ?? ''}</p>{/if}
	{#if v.ingredients.length}
		<h3 lang={uiLang()}>{t('recipe.ingredients')}</h3>
		<ul>
			{#each v.ingredients as i, n}
				{#if i.group && newGroup(n)}<li class="group">{i.group}</li>{/if}
				<li>{line(i)}</li>
			{/each}
		</ul>
	{/if}
	{#if v.steps.length}
		<h3 lang={uiLang()}>{t('recipe.steps')}</h3>
		<ol>{#each v.steps as s}<li>{s.text}</li>{/each}</ol>
	{/if}
	{#if v.notes}
		<h3 lang={uiLang()}>{t('recipe.notes')}</h3>
		<p class="pre">{v.notes}</p>
	{/if}
</article>

{#if v.text}
	<details class="card">
		<summary>{t('import.sourceText')}</summary>
		<p class="muted">{t('import.sourceTextHint')}</p>
		<p class="pre" lang={v.lang}>{v.text}</p>
	</details>
{/if}

<style>
	a,
	li,
	p,
	h2 {
		overflow-wrap: anywhere;
	}
	.pre {
		white-space: pre-wrap;
	}
	.group {
		list-style: none;
		margin: 0.6rem 0 0.2rem -1.2rem;
		font-weight: 600;
	}
	li {
		margin-bottom: 0.3rem;
	}
	summary {
		cursor: pointer;
		font-weight: 600;
		padding: 0.6rem 0;
	}
	details {
		margin-top: 1rem;
	}
</style>
