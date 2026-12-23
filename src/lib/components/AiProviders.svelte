<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { t } from '#lib/i18n/t.ts';
	import { AI_FIELDS, AI_TYPES, DEFAULT_TIMEOUT_MIN, EFFORTS, MAX_PROVIDERS, type AiProviderView, type AiType } from '#lib/ai-providers.ts';
	import PasswordInput from './PasswordInput.svelte';

	/** Sortierbare Liste der KI-Anbieter; steht im Formular der Einstellungen und schickt ihre Felder mit. */
	let { list, spare }: { list: AiProviderView[]; spare: Partial<Record<AiType, AiProviderView['key']>> } = $props();

	type Card = AiProviderView & { newKey: string; saved: AiProviderView | null };
	const cards = (l: AiProviderView[]): Card[] => l.map((p) => ({ ...p, newKey: '', saved: p }));

	let items = $state<Card[]>(untrack(() => cards(list)));
	// Nach dem Speichern den neuen Stand übernehmen (eingetippte Keys verschwinden dabei aus dem Browser)
	let seen = untrack(() => list);
	$effect(() => {
		if (list !== seen) {
			seen = list;
			items = cards(list);
		}
	});

	let root: HTMLElement;
	let said = $state('');
	let demo = $derived(items.some((p) => p.type === 'mock'));

	/** Hinzufügen, Entfernen und Sortieren lösen selbst kein Ereignis aus – das Formular prüft sonst nicht auf Änderungen */
	async function changed(focus?: string) {
		await tick();
		if (focus) root.querySelector<HTMLElement>(focus)?.focus();
		root.dispatchEvent(new Event('change', { bubbles: true }));
	}

	function add() {
		const type = (['gemini', 'claude', 'openai'] as const).find((x) => !items.some((p) => p.type === x)) ?? 'eigen';
		// Nur für dieses Formular; der Server vergibt beim Speichern eine eigene Kennung
		let n = 1;
		while (items.some((p) => p.id === `neu${n}`)) n++;
		const id = `neu${n}`;
		items.push({ id, type, url: '', model: '', effort: 'high', fallbackModels: '', timeoutMin: '', batch: false, key: spare[type] ?? null, newKey: '', saved: null });
		void changed(`#ai-${id}-type`);
	}

	function remove(i: number) {
		said = t('ai.removed', t('ai.type', items[i].type));
		items.splice(i, 1);
		void changed('.add');
	}

	function move(i: number, by: -1 | 1) {
		const j = i + by;
		if (j < 0 || j >= items.length) return;
		[items[i], items[j]] = [items[j], items[i]];
		said = t('ai.moved', t('ai.type', items[j].type), j + 1);
		// Am Ende der Liste ist der gedrückte Pfeil gesperrt: Fokus auf den anderen
		const dir = j === 0 ? 'down' : j === items.length - 1 ? 'up' : by < 0 ? 'up' : 'down';
		void changed(`#ai-${items[j].id}-${dir}`);
	}

	/** Andere Art: Angaben und Key des bisherigen Anbieters passen nicht mehr */
	function setType(p: Card, type: AiType) {
		const from = p.saved?.type === type ? p.saved : null;
		p.type = type;
		p.url = from?.url ?? '';
		p.model = from?.model ?? '';
		p.effort = from?.effort ?? 'high';
		p.fallbackModels = from?.fallbackModels ?? '';
		p.timeoutMin = from?.timeoutMin ?? '';
		p.key = from ? from.key : (spare[type] ?? null);
		p.newKey = '';
	}

	const has = (p: Card, f: (typeof AI_FIELDS)[AiType][number]) => AI_FIELDS[p.type].includes(f);
	const customised = (p: Card) => !!p.model || !!p.fallbackModels || (has(p, 'effort') && p.effort !== 'high');
</script>

{#snippet model(p: Card, required: boolean)}
	<div class="field">
		<label for="ai-{p.id}-model">{t('ai.model')}</label>
		<input
			id="ai-{p.id}-model"
			name="ai_{p.id}_model"
			bind:value={p.model}
			{required}
			maxlength="500"
			autocapitalize="off"
			spellcheck="false"
			placeholder={p.type === 'eigen' ? 'qwen2.5vl:3b' : required ? '' : t('ai.modelDefault')}
		/>
		<small class="muted">{t('ai.modelHelp', p.type)}</small>
	</div>
{/snippet}

<div class="list" bind:this={root}>
	<input type="hidden" name="ai_order" value={items.map((p) => p.id).join(',')} />
	{#if !items.length}<p class="empty muted">{t('ai.empty')}</p>{/if}
	<ol>
		{#each items as p, i (p.id)}
			{@const name = t('ai.type', p.type)}
			<li class="item">
				<div class="head">
					<span class="nr" aria-hidden="true">{i + 1}</span>
					<span class="role">{items.length === 1 ? t('ai.only') : i ? t('ai.backup') : t('ai.first')}</span>
					<span class="buttons">
						<button type="button" class="tool" id="ai-{p.id}-up" onclick={() => move(i, -1)} disabled={i === 0} aria-label={t('ai.up', name)}>↑</button>
						<button type="button" class="tool" id="ai-{p.id}-down" onclick={() => move(i, 1)} disabled={i === items.length - 1} aria-label={t('ai.down', name)}>↓</button>
						<button type="button" class="tool" onclick={() => remove(i)} aria-label={t('ai.remove', name)}>✕</button>
					</span>
				</div>
				<div class="field">
					<label for="ai-{p.id}-type">{t('ai.provider')}</label>
					<select id="ai-{p.id}-type" name="ai_{p.id}_type" value={p.type} onchange={(e) => setType(p, e.currentTarget.value as AiType)}>
						{#each AI_TYPES as x (x)}
							{#if x !== 'mock' || items.length === 1 || p.type === 'mock'}<option value={x}>{t('ai.type', x)}</option>{/if}
						{/each}
					</select>
					{#if p.type === 'eigen' || p.type === 'mock'}<small class="muted">{t('ai.typeHelp', p.type)}</small>{/if}
				</div>
				{#if has(p, 'url')}
					<div class="field">
						<label for="ai-{p.id}-url">{t('ai.url')}</label>
						<input id="ai-{p.id}-url" name="ai_{p.id}_url" type="url" bind:value={p.url} required maxlength="500" placeholder="http://host:11434/v1" />
						<small class="muted">{t('ai.urlHelp')}</small>
					</div>
				{/if}
				{#if p.type === 'openai' || p.type === 'eigen'}{@render model(p, true)}{/if}
				{#if p.type !== 'mock'}
					<div class="field">
						<label for="ai-{p.id}-key">{t('ai.key')}</label>
						<PasswordInput
							id="ai-{p.id}-key"
							name="ai_{p.id}_key"
							autocomplete="new-password"
							maxlength={500}
							value={p.newKey}
							oninput={(e) => (p.newKey = e.currentTarget.value)}
							placeholder={p.key ? t('set.keep') : ''}
						/>
						{#if !p.key}
							<small class="muted">{t('ai.keyHelp', p.type)}</small>
							{#if p.type === 'gemini'}
								<a class="ext" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">{t('ai.geminiLink')} ↗</a>
							{/if}
						{/if}
						{#if p.key}
							<small class="source">
								<span class="badge">{t('set.set')}</span>
								{p.key.from === 'umgebung' ? t('set.fromEnv', p.key.name) : t('set.savedHere')}
								{#if p.type === 'eigen'}
									<label class="clear"><input type="checkbox" name="ai_{p.id}_clear" value="1" /> {t('set.remove')}</label>
								{/if}
							</small>
						{/if}
					</div>
				{/if}
				{#if has(p, 'timeoutMin')}
					<div class="field">
						<label for="ai-{p.id}-timeout">{t('ai.timeout')}</label>
						<input
							id="ai-{p.id}-timeout"
							name="ai_{p.id}_timeoutMin"
							type="number"
							inputmode="numeric"
							min="1"
							max="120"
							value={p.timeoutMin}
							oninput={(e) => (p.timeoutMin = e.currentTarget.value)}
							placeholder={String(DEFAULT_TIMEOUT_MIN)}
						/>
						<small class="muted">{t('ai.timeoutHelp')}</small>
					</div>
				{/if}
				{#if p.type !== 'mock'}
					{#if i}
						<div class="field">
							<label class="check">
								<input type="checkbox" name="ai_{p.id}_batch" value="1" bind:checked={p.batch} />
								<span>{t('ai.batch')}</span>
							</label>
							<small class="muted">{t('ai.batchHelp')}</small>
						</div>
					{:else if p.batch}
						<!-- Nr. 1 übernimmt solche Läufe immer; die Wahl gilt wieder, wenn sie nach unten rückt -->
						<input type="hidden" name="ai_{p.id}_batch" value="1" />
					{/if}
				{/if}
				{#if p.type === 'gemini' || p.type === 'claude'}
					<details>
						<summary>
							<span class="name">{t('ai.advanced')}</span>
							<span class="badge" class:quiet={!customised(p)}>{customised(p) ? t('ai.customised') : t('ai.default')}</span>
						</summary>
						<div class="fields">
							{@render model(p, false)}
							{#if has(p, 'fallbackModels')}
								<div class="field">
									<label for="ai-{p.id}-fb">{t('ai.fallbackModels')}</label>
									<input
										id="ai-{p.id}-fb"
										name="ai_{p.id}_fallbackModels"
										bind:value={p.fallbackModels}
										maxlength="500"
										autocapitalize="off"
										spellcheck="false"
										placeholder="gemini-3.5-flash,gemini-3.5-flash-lite"
									/>
									<small class="muted">{t('ai.fallbackModelsHelp')}</small>
								</div>
							{/if}
							{#if has(p, 'effort')}
								<div class="field">
									<label for="ai-{p.id}-effort">{t('ai.effort')}</label>
									<select id="ai-{p.id}-effort" name="ai_{p.id}_effort" bind:value={p.effort}>
										{#each EFFORTS as x (x)}<option value={x}>{x}</option>{/each}
									</select>
								</div>
							{/if}
						</div>
					</details>
				{/if}
			</li>
		{/each}
	</ol>
	{#if !demo && items.length < MAX_PROVIDERS}
		<button type="button" class="add" onclick={add}>+ {t('ai.add')}</button>
	{/if}
	{#if items.length > 1}<p class="muted note">{t('ai.orderHelp')}</p>{/if}
	<span class="visually-hidden" role="status">{said}</span>
</div>

<style>
	.list {
		display: grid;
		gap: 0.9rem;
		margin: 1rem 0;
	}
	ol {
		display: grid;
		gap: 0.9rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	ol:empty {
		display: none;
	}
	.item {
		display: grid;
		gap: 1rem;
		min-width: 0;
		padding: 0.75rem 0.9rem 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--bg);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.nr {
		display: grid;
		place-items: center;
		flex: none;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 700;
	}
	.role {
		flex: 1;
		font-size: 0.9rem;
		font-weight: 600;
	}
	.buttons {
		display: flex;
		flex: none;
		gap: 0.3rem;
	}
	.tool {
		width: 44px;
		min-height: 44px;
		padding: 0;
	}
	.add {
		justify-self: start;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.empty,
	.note {
		margin: 0;
	}
	.note {
		font-size: 0.92rem;
	}
	.field {
		display: grid;
		gap: 0.3rem;
		min-width: 0;
	}
	.fields {
		display: grid;
		gap: 1rem;
		padding-top: 0.25rem;
	}
	summary {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 44px;
		cursor: pointer;
		list-style: none;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary::before {
		content: '›';
		font-size: 1.2rem;
		line-height: 1;
		color: var(--muted);
	}
	details[open] > summary::before {
		transform: rotate(90deg);
	}
	.name {
		flex: 1;
		font-weight: 600;
	}
	.badge.quiet {
		background: none;
		color: var(--muted);
	}
	.source {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.5rem;
		color: var(--muted);
	}
	.clear {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-weight: 400;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 44px;
		font-weight: 600;
	}
	.check input {
		flex: none;
		width: 1.25rem;
		height: 1.25rem;
	}
	.ext {
		justify-self: start;
		font-size: 0.92rem;
		font-weight: 600;
	}
</style>
