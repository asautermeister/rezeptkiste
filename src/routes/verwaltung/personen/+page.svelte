<script lang="ts">
	import { t, uiLang, uiLocale } from '#lib/i18n/t.ts';
	import { msg } from '#lib/i18n/messages.ts';
	import ShareLink from '#lib/components/ShareLink.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const date = (s: string | null) => (s ? new Date(s + 'Z').toLocaleDateString(uiLocale()) : '–');
	let withoutPassword = $derived(data.accounts.filter((a) => !a.has_password && !a.disabled).length);
</script>

<svelte:head><title>{t('admin.people')} · {t('nav.admin')} · Rezeptkiste</title></svelte:head>

<h1>{t('admin.people')}</h1>

{#if form?.error}<p class="error" role="alert">{msg(uiLang(), form.error)}</p>{/if}

{#if form?.created}
	<section class="stack created">
		<h2>{form.created.kind === 'reset' ? t('admin.resetFor', form.created.name) : t('admin.inviteFor', form.created.name)}</h2>
		<p class="muted">
			{form.created.kind === 'reset'
				? t('admin.resetText', form.created.name, form.created.days)
				: t('admin.inviteText', form.created.name, form.created.days)}
		</p>
		<ShareLink
			url={form.created.url}
			code={form.created.code}
			title={form.created.kind === 'reset' ? t('admin.resetMailTitle') : t('invite.mailTitle')}
			text={form.created.kind === 'reset'
				? t('admin.resetMailText', form.created.name)
				: t('admin.inviteMailText', form.created.name)}
		/>
	</section>
{/if}

<section>
	<ul class="people">
		{#each data.accounts as a (a.id)}
			<li class={['card', { off: a.disabled }]}>
				<div class="who">
					<strong>{a.name}</strong>
					{#if a.role === 'admin'}<span class="badge">{t('role.admin')}</span>{/if}
					{#if a.disabled}<span class="badge error">{t('admin.blocked')}</span>{:else if data.oidcOnly && !a.has_oidc}<span class="badge processing">{t('admin.notLinked')}</span>{:else if !a.has_password}<span class="badge processing">{t('admin.noPassword')}</span>{/if}
					{#if a.has_oidc}<span class="badge">PocketID</span>{/if}
					{#if a.id === data.me}<span class="muted">{t('admin.you')}</span>{/if}
					<div class="muted small">
						{t('common.recipes', a.recipes)} · {t('admin.lastSeen', date(a.last_seen_at))}
					</div>
				</div>
				<div class="actions">
					{#if !a.disabled && !data.oidcOnly}
						<form method="POST" action="?/code">
							<input type="hidden" name="id" value={a.id} />
							<button class="small">{a.has_password ? t('admin.reset') : t('admin.invite')}</button>
						</form>
					{/if}
					{#if a.has_password && !a.disabled}
						<form method="POST" action="?/role">
							<input type="hidden" name="id" value={a.id} />
							<button class="small">{a.role === 'admin' ? t('admin.revokeAdmin') : t('admin.makeAdmin')}</button>
						</form>
					{/if}
					{#if a.id !== data.me}
						<form method="POST" action="?/disable" onsubmit={(e) => !a.disabled && !confirm(t('admin.blockConfirm', a.name)) && e.preventDefault()}>
							<input type="hidden" name="id" value={a.id} />
							<button class={['small', { danger: !a.disabled }]}>{a.disabled ? t('admin.unblock') : t('admin.block')}</button>
						</form>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
	{#if data.oidcOnly}
		<p class="muted">
			{t('login.onlyVia', data.oidcOnly)}
			{data.oidcAutoCreate ? t('admin.autoCreate', data.oidcOnly) : t('admin.noAutoCreate')}
		</p>
	{:else}
		<p><a class="button" href="/einladen">{t('admin.inviteNew')}</a></p>
	{/if}
</section>

{#if !data.oidcOnly}<section class="card stack">
	<h2>{t('admin.shared')}</h2>
	{#if !data.sharedSet}
		<p class="muted">{t('admin.sharedNone')} <a href="/verwaltung/einstellungen/anmeldung">{t('admin.signIn')}</a>.</p>
	{:else if data.shared}
		<p>
			{t('admin.sharedActiveBefore')}<strong>{t('admin.active')}</strong>{t('admin.sharedActiveAfter')}
			{#if withoutPassword}{t('admin.stillUsing', withoutPassword)}{/if}
		</p>
		<form method="POST" action="?/shared" onsubmit={(e) => !confirm(t('admin.sharedOffConfirm')) && e.preventDefault()}>
			<input type="hidden" name="on" value="0" />
			<button class="danger">{t('admin.turnOff')}</button>
		</form>
	{:else}
		<p>{t('admin.isBefore')}<strong>{t('admin.off')}</strong>{t('admin.offAfter')}</p>
		<form method="POST" action="?/shared">
			<input type="hidden" name="on" value="1" />
			<button>{t('admin.turnOn')}</button>
		</form>
	{/if}
</section>{/if}

{#if data.invites.length && !data.oidcOnly}
	<section>
		<h2>{t('admin.invites')}</h2>
		<ul class="people">
			{#each data.invites as i (i.id)}
				<li class="card">
					<div class="who">
						<strong>{i.person_name ?? i.name ?? t('invite.noName')}</strong>
						<span class="badge {i.status === 'offen' ? 'processing' : ''}">{i.kind === 'reset' ? 'Reset' : t('invite.created')} · {t('invite.status', i.status)}</span>
						<div class="muted small">
							{t('common.from', i.created_by ?? '–')} {t('recipe.on', date(i.created_at))}{#if i.used_by}{' '}· {t('invite.usedBy', i.used_by)}{:else if i.status === 'offen'}{' '}· {t('invite.validUntil', date(i.expires_at))}{/if}
						</div>
					</div>
					{#if i.status === 'offen'}
						<form method="POST" action="?/revoke">
							<input type="hidden" name="id" value={i.id} />
							<button class="small">{t('invite.revoke')}</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	section {
		margin-bottom: 2rem;
	}
	.stack {
		display: grid;
		gap: 0.75rem;
	}
	.stack h2,
	.stack p {
		margin: 0;
	}
	.stack form button {
		justify-self: start;
	}
	.people {
		list-style: none;
		padding: 0;
		margin: 0 0 1rem;
		display: grid;
		gap: 0.5rem;
	}
	.people li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.6rem 1rem;
		padding: 0.75rem 1rem;
	}
	.off {
		opacity: 0.65;
	}
	.who strong {
		margin-right: 0.35rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.small {
		font-size: 0.88rem;
	}
</style>
