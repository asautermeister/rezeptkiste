<script lang="ts">
	import { t, uiLocale } from '#lib/i18n/t.ts';
	import { UI_LANG_LABEL, UI_LANGS } from '#lib/i18n/index.ts';
	import { enhance } from '$app/forms';
	import PasswordInput from '#lib/components/PasswordInput.svelte';
	import { COLOR_MODES, THEMES } from '#lib/themes.ts';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();

	// Darstellung: sofort anzeigen und im Hintergrund speichern
	let appearanceForm: HTMLFormElement | undefined = $state();
	// beschreibbar abgeleitet: folgt dem gespeicherten Wert, die Auswahl überschreibt ihn bis zum Speichern
	let theme = $derived(data.user!.theme);
	let mode = $derived(data.user!.colorMode);
	let saved = $state(false);
	function saveAppearance() {
		document.documentElement.dataset.theme = theme;
		document.documentElement.dataset.mode = mode;
		saved = false;
		appearanceForm?.requestSubmit();
	}
</script>

<svelte:head><title>{t('nav.profile')} · Rezeptkiste</title></svelte:head>

<h1>{t('nav.profile')}</h1>
<p class="muted">
	{data.role === 'admin' ? t('role.admin') : t('role.member')} · {t('profile.since', new Date(data.created + 'Z').toLocaleDateString(uiLocale()))} ·
	<a href="/?erfasst={encodeURIComponent(data.name)}">{t('profile.recipesAdded', data.recipeCount)}</a>
</p>

<div class="cards">
	{#if !data.oidcOnly}<form method="POST" action="?/password" class="card stack" id="passwort">
		<h2>{data.hasPassword ? t('profile.changePassword') : t('nav.setOwnPassword')}</h2>
		{#if !data.hasPassword && data.oidcLinked}
			<p class="muted small">{t('profile.viaOidc', data.oidc ?? 'PocketID')}</p>
		{:else if !data.hasPassword}
			<p class="notice">
				{t('profile.sharedNotice', data.name)}
			</p>
		{:else}
			<label>{t('profile.currentPassword')} <PasswordInput name="current" required autocomplete="current-password" /></label>
		{/if}
		<input type="text" name="username" value={data.name} autocomplete="username" hidden />
		<label>
			{t('profile.newPassword')}
			<PasswordInput name="password" required minlength={data.minPassword} autocomplete="new-password" />
			<small class="muted">{t('profile.passwordHint', data.minPassword)}</small>
		</label>
		<label>{t('profile.repeatPassword')} <PasswordInput name="confirm" required minlength={data.minPassword} autocomplete="new-password" /></label>
		{#if form?.pwError}<p class="error" role="alert">{form.pwError}</p>{/if}
		{#if form?.pwOk}<p class="ok" role="status">✓ {t('profile.passwordSaved')}{#if form.nowAdmin}{' '}{t('profile.nowAdmin')}{/if}</p>{/if}
		<button class="primary">{t('profile.savePassword')}</button>
	</form>{/if}

	{#if data.oidc}
		<div class="card stack" id="pocketid">
			<h2>{data.oidc}</h2>
			{#if data.oidcLinked}
				<p class="muted small">
					{t('profile.linked', data.oidc)} – {data.oidcOnly ? t('profile.linkedOnly') : t('profile.linkedOneClick')}
				</p>
				{#if data.hasPassword && !data.oidcOnly}
					<form method="POST" action="?/unlinkOidc" onsubmit={(e) => !confirm(t('profile.unlinkConfirm', data.oidc ?? '')) && e.preventDefault()}>
						<button>{t('profile.unlink')}</button>
					</form>
				{/if}
			{:else}
				<p class="muted small">{t('profile.linkHint', data.oidc, data.name)}</p>
				<!-- Link statt Formular: die Weiterleitung zum Anbieter verträgt sich so mit der CSP -->
				<a class="button" href="/login/oidc?verknuepfen=1" data-sveltekit-reload>{t('profile.link', data.oidc)}</a>
			{/if}
			{#if data.oidcStatus === 'ok'}<p class="ok" role="status">✓ {t('profile.linkedOk')}</p>{/if}
			{#if data.oidcStatus === 'vergeben'}<p class="error" role="alert">{t('profile.linkTaken', data.oidc)}</p>{/if}
			{#if data.oidcStatus === 'fehler'}<p class="error" role="alert">{t('common.tryAgain')}</p>{/if}
			{#if form?.oidcError}<p class="error" role="alert">{form.oidcError}</p>{/if}
			{#if form?.oidcUnlinked}<p class="ok" role="status">✓ {t('profile.unlinked')}</p>{/if}
		</div>
	{/if}

	<form method="POST" action="?/name" class="card stack">
		<h2>{t('profile.name')}</h2>
		<label>{t('profile.nameLabel')} <input name="name" value={data.name} required maxlength="40" /></label>
		<p class="muted small">{t('profile.nameHint')}</p>
		{#if form?.nameError}<p class="error" role="alert">{form.nameError}</p>{/if}
		{#if form?.nameOk}<p class="ok" role="status">✓ {t('profile.nameOk')}</p>{/if}
		<button>{t('profile.saveName')}</button>
	</form>

	<form
		method="POST"
		action="?/appearance"
		class="card stack"
		id="darstellung"
		bind:this={appearanceForm}
		{@attach enhance(() =>
			async ({ result, update }) => {
				await update({ reset: false });
				saved = result.type === 'success';
			})}
	>
		<h2>{t('profile.appearance')}</h2>
		<fieldset>
			<legend>{t('profile.color')}</legend>
			<div class="swatches">
				{#each THEMES as th (th.key)}
					<label class="swatch">
						<input class="visually-hidden" type="radio" name="theme" value={th.key} bind:group={theme} onchange={saveAppearance} />
						<span class="dot" style="background: linear-gradient(135deg, {th.light} 50%, {th.dark} 50%)" aria-hidden="true"></span>
						<span>{t('theme.name', th.key)}</span>
					</label>
				{/each}
			</div>
		</fieldset>
		<fieldset>
			<legend>{t('profile.mode')}</legend>
			<div class="modes">
				{#each COLOR_MODES as m (m.key)}
					<label>
						<input class="visually-hidden" type="radio" name="mode" value={m.key} bind:group={mode} onchange={saveAppearance} />
						<span>{t('mode.name', m.key)}</span>
					</label>
				{/each}
			</div>
		</fieldset>
		<p class="muted small">{t('profile.appearanceHint')}</p>
		{#if form && 'appearanceError' in form}<p class="error" role="alert">{form.appearanceError}</p>{/if}
		{#if saved}<p class="ok" role="status">✓ {t('common.saved')}</p>{/if}
		<noscript><button>{t('common.save')}</button></noscript>
	</form>

	<form method="POST" action="?/language" class="card stack" id="sprache" {@attach enhance(() => ({ update }) => update({ reset: false }))}>
		<h2>{t('profile.language')}</h2>
		<label>
			{t('lang.ui')}
			<select name="ui" value={data.user!.uiLangChoice ?? ''}>
				<option value="">{t('profile.langDefault', UI_LANG_LABEL[data.uiDefault])}</option>
				{#each UI_LANGS as l (l)}<option value={l}>{UI_LANG_LABEL[l]}</option>{/each}
			</select>
		</label>
		{#if data.languages.length > 1}
			<label>
				{t('profile.recipeLang')}
				<select name="lang" value={data.user!.langChoice ?? ''}>
					<option value="">{t('profile.langDefault', data.languages[0].label)}</option>
					{#each data.languages as l (l.code)}<option value={l.code}>{l.label}</option>{/each}
				</select>
			</label>
			<p class="muted small">{t('profile.recipeLangHint')}</p>
		{/if}
		{#if form && 'langError' in form}<p class="error" role="alert">{form.langError}</p>{/if}
		{#if form?.langOk}<p class="ok" role="status">✓ {t('common.saved')}</p>{/if}
		<button>{t('profile.saveLanguage')}</button>
	</form>

	<form method="POST" action="?/others" class="card stack">
		<h2>{t('profile.devices')}</h2>
		<p class="muted small">{t('profile.devicesHint')}</p>
		{#if form?.othersOk}<p class="ok" role="status">✓ {t('profile.devicesOk')}</p>{/if}
		<button>{t('profile.devicesButton')}</button>
	</form>
</div>

<style>
	.cards {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
		align-items: start;
	}
	.stack {
		display: grid;
		gap: 0.9rem;
	}
	.stack h2 {
		margin: 0;
		font-size: 1.25rem;
	}
	.stack p {
		margin: 0;
	}
	.stack button,
	.stack .button {
		justify-self: start;
	}
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
		min-width: 0;
	}
	legend {
		font-weight: 600;
		padding: 0;
		margin-bottom: 0.5rem;
	}
	.swatches {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 4.5rem));
		gap: 0.25rem;
	}
	.swatch {
		display: grid;
		justify-items: center;
		gap: 0.3rem;
		padding: 0.3rem 0;
		font-size: 0.8rem;
		font-weight: 400;
		cursor: pointer;
	}
	.dot {
		width: 40px;
		height: 40px;
		border-radius: 50%;
		border: 1px solid var(--border);
	}
	.swatch:has(input:checked) .dot {
		box-shadow:
			0 0 0 3px var(--surface),
			0 0 0 5px var(--text);
	}
	.swatch:has(input:checked) {
		font-weight: 700;
	}
	.swatch:has(input:focus-visible) .dot,
	.modes label:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 4px;
	}
	.modes {
		display: inline-flex;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		overflow: hidden;
	}
	.modes label {
		display: flex;
		align-items: center;
		min-height: 44px;
		padding: 0 0.9rem;
		font-weight: 400;
		cursor: pointer;
	}
	.modes label + label {
		border-left: 1px solid var(--border);
	}
	.modes label:has(input:checked) {
		background: var(--accent);
		color: var(--accent-contrast);
		font-weight: 600;
	}
	.small,
	label small {
		font-size: 0.88rem;
		font-weight: 400;
	}
	.ok {
		color: var(--ok);
		font-weight: 600;
	}
</style>
