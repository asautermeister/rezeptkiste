<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { Copier } from '#lib/copy.svelte.ts';
	import { t, uiLang, uiLocale } from '#lib/i18n/t.ts';
	import { msg } from '#lib/i18n/messages.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Zeiten erst im Browser formatieren – in seiner Zeitzone
	let mounted = $state(false);
	onMount(() => (mounted = true));
	const when = (s: string) => (mounted ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString(uiLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : '…');

	let field = $state<HTMLInputElement>();
	const copier = new Copier();
	async function copy(token: string) {
		// Klappt es nicht, ist das Token wenigstens schon markiert
		if (!(await copier.copy(token))) field?.select();
	}
</script>

<svelte:head><title>{t('api.title')} · {t('nav.admin')} · Rezeptkiste</title></svelte:head>

<h1>{t('api.title')}</h1>
<p>{t('api.intro')}</p>
<p class="notice">{t('api.household')}</p>
{#if data.insecure}<p class="error" role="alert">{t('api.insecure')}</p>{/if}

{#if form?.error}<p class="error" role="alert">{msg(uiLang(), form.error)}</p>{/if}

{#if form?.created}
	<section class="card stack created" role="status">
		<h2>{t('api.createdFor', form.created.name)}</h2>
		<label>{t('api.token')}<input bind:this={field} readonly value={form.created.token} onfocus={(e) => e.currentTarget.select()} /></label>
		<button type="button" class="primary" onclick={() => copy(form.created!.token)}>{copier.label(t('api.copy'))}</button>
		<p class="muted">{t('api.once')}</p>
	</section>
{/if}

<section class="card">
	<form method="POST" action="?/create" class="stack" {@attach enhance()}>
		<h2>{t('api.new')}</h2>
		<label>{t('api.name')}<input name="name" required maxlength="60" autocomplete="off" placeholder="Home Assistant" value={form?.error ? (form.name ?? '') : ''} /></label>
		<fieldset>
			<legend>{t('api.scopes')}</legend>
			<p class="muted meta">{t('api.scopesHint')}</p>
			{#each data.scopes as x (x)}
				<label class="check"><input type="checkbox" name="scope" value={x} checked={form?.scopes?.includes(x) ?? false} /> <span>{t('api.scope', x)}</span></label>
			{/each}
		</fieldset>
		<button class="primary">{t('api.create')}</button>
	</form>
</section>

<section>
	<h2>{t('api.tokens')}</h2>
	{#if data.tokens.length}
		<ul>
			{#each data.tokens as x (x.id)}
				<li class="card">
					<div class="who">
						<strong>{x.name}</strong>
						{#if x.inactive}<span class="badge error">{t('api.inactive')}</span>{/if}
						<div class="meta">{x.scopes.map((y) => t('api.scopeShort', y)).join(', ')}</div>
						<div class="muted meta">
							{t('api.createdBy', x.created_by, when(x.created_at))} · {x.last_used_at ? t('api.lastUsed', when(x.last_used_at)) : t('api.neverUsed')}
						</div>
						{#if x.inactive}<div class="meta">{t('api.inactiveWhy', x.created_by)}</div>{/if}
					</div>
					<form method="POST" action="?/revoke" {@attach enhance(({ cancel }) => { if (!confirm(t('api.revokeConfirm', x.name))) cancel(); })}>
						<input type="hidden" name="id" value={x.id} />
						<button class="meta danger" aria-label="{t('api.revoke')}: {x.name}">{t('api.revoke')}</button>
					</form>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">{t('api.none')}</p>
	{/if}
</section>

<section>
	<h2>{t('api.try')}</h2>
	<p>{t('api.tryText')}</p>
	<pre><code>curl -H "Authorization: Bearer rezeptkiste_…" {data.address}/api/v1/info</code></pre>
</section>

{#if data.mcp}
	<section>
		<h2>{t('api.mcp')}</h2>
		<p>{t('api.mcpText')}</p>
		<pre><code>claude mcp add --transport http rezeptkiste {data.address}/api/mcp --header "Authorization: Bearer rezeptkiste_…"</code></pre>
		<p class="muted">{t('api.mcpPrivacy')}</p>
	</section>
{/if}

<style>
	section {
		margin-bottom: 2rem;
	}
	h2 {
		margin: 0 0 0.5rem;
	}
	.stack {
		display: grid;
		gap: 0.75rem;
	}
	.stack h2,
	.stack p {
		margin: 0;
	}
	.stack button {
		justify-self: start;
	}
	.stack label {
		display: grid;
		gap: 0.3rem;
		font-weight: 600;
	}
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
	}
	legend {
		padding: 0;
		font-weight: 600;
	}
	.stack .check {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 44px;
		padding: 0.4rem 0;
		line-height: 1.35;
		font-weight: 400;
	}
	.check input {
		width: 1.3rem;
		height: 1.3rem;
		min-height: 0;
		flex: none;
		accent-color: var(--accent);
	}
	.created {
		border-color: var(--accent);
	}
	.created input {
		font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.5rem;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.6rem 1rem;
		padding: 0.75rem 1rem;
	}
	.who {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.meta {
		font-size: 0.88rem;
	}
	pre {
		overflow-x: auto;
		padding: 0.75rem 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
	}
</style>
