<script lang="ts">
	import { t, uiLang, uiLocale } from '#lib/i18n/t.ts';
	import { msg } from '#lib/i18n/messages.ts';
	import { settingSections } from '#lib/i18n/settings.ts';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { trackUnsaved } from '#lib/unsaved.svelte.ts';
	import AiProviders from '#lib/components/AiProviders.svelte';
	import PasswordInput from '#lib/components/PasswordInput.svelte';
	import { page } from '$app/state';
	import type { SettingField, SettingSection } from '#lib/settings-schema.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Aktuelle Auswahl (für Felder, die nur bei bestimmten Werten erscheinen)
	const fromData = () => Object.fromEntries(Object.entries(data.fields).map(([k, f]) => [k, f.value]));
	let vals = $state<Record<string, string>>(fromData());
	// Nach dem Speichern die neuen Werte übernehmen – nur geänderte, damit ein zweites Formular seine Eingaben behält
	let loaded = fromData();
	$effect(() => {
		const now = fromData();
		for (const k in now) if (now[k] !== loaded[k]) vals[k] = now[k];
		loaded = now;
	});
	const unsaved = trackUnsaved(
		() => t('set.leave'),
		() => (vals = fromData())
	);

	// Auf- und zugeklappte Blöcke: was man selbst gewählt hat, gilt bis zum Seitenwechsel vor der Vorgabe
	let folds = $state<Record<string, boolean>>({});
	// als $derived, damit neu geladene Daten (nach dem Speichern) nichts zuklappen
	let place = $derived(`${data.section}${page.url.hash}`);
	$effect(() => {
		void place;
		folds = {};
	});

	const visible = (f: SettingField) => !f.when || f.when.is.includes(vals[f.when.key] ?? '');
	// Abschnitte ausgeschalteter Funktionen ausblenden (auch in der Ersteinrichtung)
	let all = $derived(settingSections(uiLang()).filter((x) => !data.hiddenSections.includes(x.id)));
	let sections = $derived(all.filter((x) => x.id === data.section));
	let single = $derived(data.setup ? undefined : sections[0]);
	// PocketID gehört zur Anmeldung und steht dort eingeklappt darunter
	let pocketid = $derived(data.section === 'anmeldung' && !data.setup ? all.find((x) => x.id === 'pocketid') : undefined);
	// Ohne Abschnitt: alte Links wie …/einstellungen#mealie zur Unterseite, sonst zum ersten Abschnitt
	onMount(() => {
		if (data.setup || data.section) return;
		const wanted = location.hash.slice(1);
		const target = all.find((x) => x.id === wanted) ?? all[0];
		if (target) goto(`/verwaltung/einstellungen/${target.id}`, { replaceState: true });
	});
	let oidcSet = $derived(data.fields.OIDC_ISSUER.set && data.fields.OIDC_CLIENT_ID.set);
	// Ohne JavaScript bleibt man so auch nach einer Fehlermeldung in der Einrichtung
	const action = (name: string) => `?/${name}${data.setup ? '&einrichtung=1' : ''}`;
</script>

<svelte:head><title>{data.setup ? t('set.setup') : (single?.title ?? t('admin.settings'))} · {t('nav.admin')} · Rezeptkiste</title></svelte:head>

{#if !data.setup}
	<h1>{single?.title ?? t('admin.settings')}</h1>
	{#if !single}
		<ul class="fallback">
			{#each all as x (x.id)}<li><a href="/verwaltung/einstellungen/{x.id}">{x.title}</a></li>{/each}
		</ul>
	{/if}
{:else if data.setup.next}
	<p class="steps muted">{t('set.step', data.setup.index + 1, data.setup.total)}</p>
	{#if data.setup.index === 0}
		<div class="notice welcome">
			<strong>{t('set.welcome')}</strong>
			{t('set.welcomeText')}
			<em>{t('set.welcomePath')}</em>{t('set.welcomeAfter')}
		</div>
	{/if}
{/if}

{#if data.safeMode}
	<p class="error" role="alert">
		<strong>{t('set.safeMode')}</strong> {t('set.safeModeText')}
	</p>
{/if}

{#if data.setup && !data.setup.next}
	<section class="card stack done">
		<h1>{t('set.done')}</h1>
		<p>{t('set.ready')}</p>
		<ul>
			<li><a href="/neu">{t('set.firstRecipe')}</a> {t('set.firstRecipeHow')}</li>
			<li><a href="/einladen">{t('set.inviteFamily')}</a></li>
			<li><a href="/verwaltung">{t('set.allSettings')}</a> {t('set.anytime')}</li>
		</ul>
		{#if data.offerExamples}
			<form method="POST" action="/verwaltung/daten?/addExamples" class="examples">
				<p>{t('examples.text')}</p>
				<button>{t('examples.add')}</button>
			</form>
		{/if}
		<a class="button primary" href="/?willkommen=1">{t('set.toApp')}</a>
	</section>
{/if}

{#snippet field(f: SettingField)}
	{const label = $derived(f.label)}
	{const st = $derived(data.fields[f.key])}
	<input type="hidden" name="__field" value={f.key} />
	<div class="field">
		{#if f.type === 'bool'}
			<label class="check">
				<input
					type="checkbox"
					name={f.key}
					value="1"
					checked={vals[f.key] === '1'}
					onchange={(e) => (vals[f.key] = e.currentTarget.checked ? '1' : '')}
				/>
				<span>{label}</span>
			</label>
		{:else}
			{#if f.type === 'multi'}<span class="label">{label}</span>{:else}<label for="f-{f.key}">{label}</label>{/if}
			{#if f.type === 'multi'}
				<div class="multi" id="f-{f.key}" role="group" aria-label={label}>
					{#each f.options ?? [] as o (o.value)}
						<label class="check">
							<input type="checkbox" name={f.key} value={o.value} checked={st.value.split(',').includes(o.value)} />
							<span>{o.label}</span>
						</label>
					{/each}
				</div>
			{:else if f.type === 'select'}
				<select id="f-{f.key}" name={f.key} value={vals[f.key]} onchange={(e) => (vals[f.key] = e.currentTarget.value)}>
					{#each f.options ?? [] as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
				</select>
			{:else if f.type === 'secret' || f.type === 'password'}
				<PasswordInput
					id="f-{f.key}"
					name={f.key}
					autocomplete="new-password"
					placeholder={st.set ? t('set.keep') : ''}
				/>
			{:else}
				<input
					id="f-{f.key}"
					name={f.key}
					type={f.type === 'number' ? 'number' : f.type === 'url' ? 'url' : f.type === 'time' ? 'time' : 'text'}
					value={vals[f.key]}
					oninput={(e) => (vals[f.key] = e.currentTarget.value)}
					placeholder={f.placeholder ?? f.fallback ?? ''}
					inputmode={f.type === 'number' ? 'numeric' : undefined}
				/>
			{/if}
		{/if}
		{#if f.help}<small class="muted">{f.help}</small>{/if}
		{#if f.link}
			<a class="ext" href={f.link.href} target="_blank" rel="noopener noreferrer">{f.link.label} ↗</a>
		{/if}
		<small class="source">
			{#if (f.type === 'secret' || f.type === 'password') && st.set}<span class="badge">{t('set.set')}</span>{/if}
			{#if st.source === 'verwaltung'}
				{t('set.savedHere')} ·
				<button class="link underline" formaction={action('reset')} name="reset" value={f.key}>
					{st.envSet ? t('set.resetToEnv') : t('set.reset')}
				</button>
			{:else if st.source === 'konfiguration'}
				{t('set.fromEnv', f.key)}
			{/if}
			{#if (f.type === 'secret' || f.type === 'password') && st.set}
				<label class="clear"><input type="checkbox" name="{f.key}__clear" value="1" /> {t('set.remove')}</label>
			{/if}
		</small>
	</div>
{/snippet}

{#snippet body(s: SettingSection)}
	{const shown = $derived(s.fields.filter(visible))}
	{const formId = $derived(s.id)}
	<p class="intro">{s.intro}</p>
	{#if s.id === 'oeffentlich' && data.publicOn}
		<p>
			{#if data.shared}<a href="/oeffentlich">{t('admin.publicOpen')}</a>{:else}{t('admin.publicOn')} <a href="/oeffentlich">/oeffentlich</a>.{/if}
		</p>
	{/if}
	{#if s.id === 'pocketid'}
		<p class="callback">
			{t('set.callback')}<br /><code>{data.callbackUrl}</code>
		</p>
		{#if oidcSet && !data.linked}
			<p class="muted">{t('set.notLinked')} <a href="/profil">{t('set.linkPath')}</a>.</p>
		{/if}
	{/if}

	<form
		method="POST"
		action={action('save')}
		{@attach unsaved.form(formId)}
		{@attach enhance(({ submitter }) =>
			async ({ result, update }) => {
				const key = submitter?.getAttribute('name') === 'reset' ? (submitter.getAttribute('value') ?? undefined) : undefined;
				// vor der Weiterleitung zum nächsten Schritt, sonst käme die Rückfrage
				if (result.type === 'redirect') await unsaved.markSaved(s.id);
				await update({ reset: false });
				if (result.type === 'success') await unsaved.markSaved(s.id, key === 'AI_PROVIDERS' ? undefined : key);
			})}
	>
		<input type="hidden" name="section" value={s.id} />
		{#if data.setup?.next}<input type="hidden" name="weiter" value={data.setup.next} />{/if}
		{#if s.id === 'erkennung' && data.ai}
			<AiProviders list={data.ai.list} spare={data.ai.spare} />
			{#if data.ai.stored}
				<p class="reset">
					<button
						class="link underline"
						formaction={action('reset')}
						formnovalidate
						name="reset"
						value="AI_PROVIDERS"
						onclick={(e) => !confirm(t('ai.resetConfirm')) && e.preventDefault()}
					>
						{data.ai.envSet ? t('ai.resetToEnv') : t('ai.reset')}
					</button>
				</p>
			{/if}
		{:else}
			<div class="fields">
				{#each shown as f (f.key)}{@render field(f)}{/each}
			</div>
		{/if}
		{#if form?.section === s.id}
			{#if form.error}<p class="error" role="alert">{msg(uiLang(), form.error)}</p>{/if}
			{#if 'saved' in form}<p class="ok" role="status">{form.saved ? t('set.saved') : t('set.unchanged')}</p>{/if}
			{#if 'resetAi' in form}<p class="ok" role="status">{t('ai.wasReset')}</p>{/if}
			{#if 'reset' in form}<p class="ok" role="status">{t('set.wasReset', form.reset ?? '')}</p>{/if}
		{/if}
		<div class="actions">
			{#if unsaved.dirty[s.id]}<span class="unsaved" role="status">{t('set.unsaved')}</span>{/if}
			{#if !data.setup}
				<button class="primary">{t('common.save')}</button>
			{:else}
				{#if data.setup.prev}<a class="button" href={data.setup.prev}>{t('common.back')}</a>{/if}
				<a class="button" href={data.setup.next}>{t('set.skip')}</a>
				<button class="primary">{t('set.saveNext')}</button>
			{/if}
		</div>
	</form>
{/snippet}

{#each sections as s (s.id)}
	<section class="card stack" id={s.id}>
		{#if !single}<h2>{s.title}</h2>{/if}
		{@render body(s)}
	</section>
	{#if s.id === 'anmeldung' && pocketid}
		<details
			class="card section"
			id="pocketid"
			open={folds.pocketid ?? (page.url.hash === '#pocketid' || form?.section === 'pocketid')}
			ontoggle={(e) => (folds.pocketid = e.currentTarget.open)}
			oninvalidcapture={(e) => (e.currentTarget.open = true)}
		>
			<summary>
				<span class="name">PocketID</span>
				<span class={['badge', { quiet: !oidcSet }]}>{oidcSet ? t('set.oidcOn') : t('set.oidcOff')}</span>
			</summary>
			<div class="stack">{@render body(pocketid)}</div>
		</details>
	{/if}
	{#if s.id === 'sprachen' && !data.setup && data.translate && (data.translate.n || data.translate.running)}
		<section class="card extra">
			<h2>{t('admin.translations')}</h2>
			<p class="intro">{t('admin.translationsText')}</p>
			{#if data.translate.running}
				<p class="muted"><strong>{t('admin.running')}</strong> {t('admin.reloadLater')}</p>
			{:else}
				<form method="POST" action="?/translate">
					<button>{t('admin.translateButton', data.translate.n)}</button>
				</form>
				{#if data.translate.error}<p class="error">{t('admin.lastAttempt', msg(uiLang(), data.translate.error))}</p>{/if}
			{/if}
		</section>
	{/if}
	{#if s.id === 'oeffentlich' && !data.setup && data.shared}
		<section class="card extra">
			<h2>{t('pubshare.listTitle')}</h2>
			{#if data.shared.length}
				<ul class="shared">
					{#each data.shared as r (r.id)}
						<li>
							<span>
								<a href="/rezept/{r.id}">{r.title || t('recipe.recipe')}</a>
								<small class="muted">{new Date(r.at.replace(' ', 'T') + 'Z').toLocaleDateString(uiLocale())}{r.by ? ` · ${r.by}` : ''}</small>
							</span>
							<form method="POST" action="?/unpublish" {@attach enhance()}>
								<input type="hidden" name="recipe" value={r.id} />
								<button class="small" aria-label={t('pubshare.stopFor', r.title)}>{t('pubshare.stop')}</button>
							</form>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted">{t('pubshare.listEmpty')}</p>
			{/if}
		</section>
	{/if}
	{#if s.id === 'mealie' && !data.setup}
		<section class="card extra">
			<h2>{t('admin.mealie')}</h2>
			{#if form?.section === 'mealie' && form.error}<p class="error" role="alert">{msg(uiLang(), form.error)}</p>{/if}
			{#if data.mealie}
				<p class="intro">{t('admin.mealieBefore')}<code>{data.mealie.host}</code>{t('admin.mealieAfter')}</p>
				{#if data.mealie.running}
					<p class="muted"><strong>{t('admin.running')}</strong> {t('admin.reloadLater')}</p>
					{#if data.mealie.last?.status === 'done' && data.mealie.last.total}<p class="muted">{t('admin.mealieSoFar', data.mealie.last.imported, data.mealie.last.total)}</p>{/if}
				{:else}
					{#if data.mealie.last}
						{#if data.mealie.last.status === 'done'}<p class="muted">
							{t('admin.mealieLast', data.mealie.last.imported, data.mealie.last.total, data.mealie.last.failed ?? 0)}
						</p>{/if}
						{#if data.mealie.last.lastError}<p class="error">{t('admin.lastError', data.mealie.last.lastError)}</p>{/if}
					{/if}
					<form method="POST" action="?/mealie">
						<button>{data.mealie.last ? t('admin.mealieNew') : t('admin.mealieAll')}</button>
					</form>
				{/if}
			{:else}
				<p class="muted">{t('admin.mealieSetupAbove')}</p>
			{/if}
		</section>
	{/if}
{/each}

<style>
	h1 {
		margin: 0.25rem 0 0.5rem;
	}
	section {
		margin-top: 1rem;
	}
	.steps {
		margin: 0;
		font-weight: 600;
	}
	.welcome {
		margin: 0.5rem 0;
	}
	.intro {
		margin: 0;
	}
	.extra {
		display: grid;
		gap: 0.75rem;
	}
	.extra h2,
	.extra p {
		margin: 0;
	}
	.shared {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.75rem;
	}
	.shared li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.shared small {
		display: block;
	}
	.shared a {
		overflow-wrap: anywhere;
	}
	.shared button {
		white-space: nowrap;
	}
	.callback code {
		overflow-wrap: anywhere;
		user-select: all;
	}
	.fields {
		display: grid;
		gap: 1rem;
		margin: 1rem 0;
	}
	.reset {
		margin: 0 0 1rem;
		font-size: 0.92rem;
	}
	.reset button {
		padding-inline: 0;
		text-align: left;
	}
	details.section {
		margin-top: 1rem;
		padding-top: 0;
		padding-bottom: 0;
	}
	summary {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 48px;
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
	.section > .stack {
		padding-bottom: 1.25rem;
	}
	.field {
		display: grid;
		gap: 0.3rem;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-weight: 600;
		min-height: 44px;
	}
	.multi .check {
		font-weight: 400;
		font-size: 1rem;
	}
	.label {
		font-weight: 600;
		font-size: 0.95rem;
	}
	.multi {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
		gap: 0.35rem 1rem;
	}
	.check input {
		width: 1.25rem;
		height: 1.25rem;
	}
	.source {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.5rem;
		color: var(--muted, inherit);
		font-size: 0.85rem;
	}
	.source:empty {
		display: none;
	}
	.clear {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-weight: 400;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		justify-content: flex-end;
	}
	.examples {
		margin-bottom: 1rem;
	}
	.examples p {
		margin: 0 0 0.5rem;
	}
	.unsaved {
		margin-right: auto;
		align-self: center;
		font-size: 0.9rem;
		color: var(--muted);
	}
	.ext {
		justify-self: start;
		font-size: 0.92rem;
		font-weight: 600;
	}
	.ok {
		color: var(--accent);
		font-weight: 600;
	}
	.done ul {
		margin: 0;
		padding-left: 1.2rem;
	}
	.done li {
		margin-bottom: 0.4rem;
	}
</style>
