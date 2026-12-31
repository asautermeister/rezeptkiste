<script lang="ts">
	import { t as tr } from '#lib/i18n/t.ts';
	import { buildTechieTable } from '#lib/techie-table.ts';
	import type { Ingredient, Step } from '#lib/recipe.ts';

	let { ingredients, steps, amount }: { ingredients: Ingredient[]; steps: Step[]; amount: (ing: Ingredient) => string } = $props();

	let t = $derived(buildTechieTable(ingredients, steps));
</script>

{#if t.rows.length && t.matched}
	<div class="scroll">
		<table>
			<tbody>
				{#each t.head as si}
					<tr><td class="step head" colspan={t.cols}>{steps[si].text}</td></tr>
				{/each}
				{#each t.rows as row}
					<tr>
						{#each row as c}
							{#if c.kind === 'ing'}
								{const ing = $derived(ingredients[c.index])}
								<td class="ing" colspan={c.colspan} title={ing.original}>
									<span class="qty">{amount(ing)}</span>
									{ing.item}{#if ing.note}<span class="muted">, {ing.note}</span>{/if}
								</td>
							{:else}
								<td class="step" colspan={c.colspan} rowspan={c.rowspan}>{steps[c.index].text}</td>
							{/if}
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="muted hint">{tr('techie.guess')}</p>
{:else}
	<p class="muted">{tr('techie.none')}</p>
{/if}

<style>
	.scroll {
		overflow-x: auto;
		-webkit-overflow-scrolling: touch;
	}
	table {
		border-collapse: collapse;
		font-size: 0.85rem;
		line-height: 1.3;
		width: 100%;
	}
	td {
		border: 1px solid var(--accent);
		padding: 0.35rem 0.5rem;
		vertical-align: middle;
	}
	.ing {
		min-width: 9rem;
		max-width: 14rem;
	}
	.qty {
		display: block;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.step {
		min-width: 7.5rem;
		max-width: 14rem;
		text-align: center;
		background: var(--accent-soft);
	}
	.step.head {
		max-width: none;
	}
	.hint {
		font-size: 0.8rem;
		margin: 0.5rem 0 1.25rem;
	}
</style>
