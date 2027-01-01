<script lang="ts">
	import { t } from '#lib/i18n/t.ts';
	import BackupRestore from '#lib/components/BackupRestore.svelte';
	import NightlyBackup from '#lib/components/NightlyBackup.svelte';
	import RecipeFile from '#lib/components/RecipeFile.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{t('admin.data')} · {t('nav.admin')} · Rezeptkiste</title></svelte:head>

<h1>{t('admin.data')}</h1>

<section class="card stack">
	<h2>Backup</h2>
	<p>
		{t('admin.backupText', data.backup.recipes, data.backup.photos)}<code>SESSION_SECRET</code>{t('admin.backupTextAfter')}
	</p>
	<div><a class="button" href="/verwaltung/backup/herunterladen" download>{t('admin.backupDownload')}</a></div>
	<details>
		<summary>{t('backup.restore')}</summary>
		<p>
			{t('admin.restoreA')}<strong>{t('admin.restoreAll')}</strong>{t('admin.restoreB')}<code>.backup/vorher-….db</code>{t('admin.restoreC')}<code>SETTINGS_SAFE_MODE=1</code>{t('admin.restoreD')}
		</p>
		<BackupRestore />
	</details>
</section>

{#if data.nightly}
	<NightlyBackup status={data.nightly} done={form?.nightlyDone} />
{/if}

{#if data.features.json}
	<RecipeFile check={form?.fileCheck} imported={form?.fileImported} expired={form?.fileExpired} />
{/if}

<!-- Aufgaben nur zeigen, wenn es etwas zu tun gibt -->
{@render batch(data.classify, 'classify', t('admin.classify'), t('admin.classifyText'), t('admin.classifyButton', data.classify.n))}
{@render batch(data.times, 'times', t('admin.times'), t('admin.timesText'), t('admin.timesButton', data.times.n))}

{#snippet batch(job: { n: number; running: boolean; error: string | null }, action: string, title: string, text: string, button: string)}
	{#if job.n || job.running}
		<section class="card stack">
			<h2>{title}</h2>
			<p>{text}</p>
			{#if job.running}
				<p class="muted"><strong>{t('admin.running')}</strong> {t('admin.reloadLater')}</p>
			{:else}
				<form method="POST" action="?/{action}"><button>{button}</button></form>
				{#if job.error}<p class="error">{t('admin.lastAttempt', job.error)}</p>{/if}
			{/if}
		</section>
	{/if}
{/snippet}

{#if form?.examplesRemoved !== undefined}
	<p class="notice" role="status">{t('examples.removed', form.examplesRemoved)}</p>
{/if}
{#if data.examples.offer || data.examples.present}
	<section class="card stack">
		<h2>{t('examples.title')}</h2>
		{#if data.examples.present}
			<p>{t('examples.present', data.examples.present)}</p>
			<form method="POST" action="?/removeExamples" onsubmit={(e) => !confirm(t('examples.removeConfirm', data.examples.present)) && e.preventDefault()}>
				<button>{t('examples.remove', data.examples.present)}</button>
			</form>
		{:else}
			<p>{t('examples.text')}</p>
			<form method="POST" action="?/addExamples"><button>{t('examples.add')}</button></form>
		{/if}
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
</style>
