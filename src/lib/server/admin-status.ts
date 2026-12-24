import { inviteStatus, listAccounts, listInvites, getSetting, setSetting, sharedLoginEnabled } from './accounts.ts';
import { backupStats } from './backup.ts';
import { config } from './config.ts';
import { db, schemaVersion } from './db.ts';
import { extractorInfo } from './extractor/index.ts';
import { featureEnabled, features } from './features.ts';
import { classifyRunning, lastClassifyError, lastMealieRun, lastTranslateAllError, mealieRunning, translateAllRunning } from './jobs.ts';
import { countToClassify, recipesToTranslate } from './recipes.ts';
import { nightlyCopies, nightlyError } from './nightly.ts';
import { proxyWithoutAddressHeader } from './session.ts';
import { langLabel } from '#lib/languages.ts';

const FAILED_SHOWN = 3;

const failedCount = () => (db().prepare(`SELECT COUNT(*) AS n FROM recipes WHERE status = 'error'`).get() as { n: number }).n;

/** Letzter Mealie-Abgleich ganz fehlgeschlagen (nur wenn eingeschaltet, gerade keiner läuft und höchstens 7 Tage her) */
function mealieError(): string | null {
	if (!config.mealie || mealieRunning()) return null;
	const last = lastMealieRun();
	if (last?.status !== 'error' || !last.finished_at) return null;
	if (Date.now() - Date.parse(last.finished_at.replace(' ', 'T') + 'Z') > 7 * 86_400_000) return null;
	return last.lastError ?? 'ohne Meldung';
}

const schemaMismatch = () => {
	const s = schemaVersion();
	return s.current === s.latest ? null : s;
};

/** Offene Probleme, wie sie an der Übersicht stehen */
const problemCount = () =>
	failedCount() + (mealieError() ? 1 : 0) + (proxyWithoutAddressHeader() ? 1 : 0) + (nightlyError() ? 1 : 0) + (schemaMismatch() ? 1 : 0);

/** Für die Schnittstelle: nur Zahlen und Zeiten, keine Titel, Fehlertexte oder Pfade */
export function statusSummary() {
	const count = (status: string) => (db().prepare('SELECT COUNT(*) AS n FROM recipes WHERE status = ?').get(status) as { n: number }).n;
	const nightly = featureEnabled('nachtbackup');
	const review = count('review');
	return {
		problems: problemCount(),
		recipes: { total: count('ready') + review, review, failed: failedCount() },
		backup: {
			nightly,
			last_at: nightly ? (nightlyCopies()[0]?.at ?? null) : null,
			failed: !!nightlyError(),
			last_download_at: getSetting('last_backup_download') ?? null
		}
	};
}

/** Zahlen für die Navigation: Fehler an der Übersicht, offene Aufgaben an „Daten & Backup“ und „Sprachen“ */
export function adminBadges() {
	return {
		problems: problemCount(),
		classify: countToClassify(),
		translate: recipesToTranslate().length
	};
}

/** „Braucht Aufmerksamkeit“: nur, was jetzt noch offen ist – Behobenes verschwindet von selbst. */
export function attention() {
	const failed = db()
		.prepare(
			`SELECT r.id, r.error, r.updated_at, r.source_url IS NOT NULL AS from_web,
			        (SELECT c.title FROM recipe_content c WHERE c.recipe_id = r.id
			         ORDER BY c.lang = r.original_lang DESC LIMIT 1) AS title
			   FROM recipes r WHERE r.status = 'error' ORDER BY r.updated_at DESC, r.id DESC LIMIT ?`
		)
		.all(FAILED_SHOWN) as { id: number; error: string | null; updated_at: string; from_web: number; title: string | null }[];
	const classify = countToClassify();
	const translate = recipesToTranslate().length;
	return {
		/** Proxy-Header gesehen, aber ADDRESS_HEADER fehlt (Login-Sperre gilt dann für alle gemeinsam) */
		proxyHint: proxyWithoutAddressHeader(),
		schema: schemaMismatch(),
		failed: failed.map((r) => ({
			id: r.id,
			title: r.title,
			fromWeb: !!r.from_web,
			error: r.error?.slice(0, 300) ?? null,
			at: r.updated_at.replace(' ', 'T') + 'Z'
		})),
		failedMore: Math.max(0, failedCount() - failed.length),
		mealieError: mealieError(),
		nightlyError: nightlyError(),
		classify: classify ? { n: classify, running: classifyRunning(), error: lastClassifyError() } : null,
		translate: translate ? { n: translate, running: translateAllRunning(), error: lastTranslateAllError() } : null
	};
}

/** Kurzer Stand je Bereich für die Übersicht */
export function areaStatus() {
	const ai = extractorInfo();
	const f = Object.values(features());
	return {
		persons: listAccounts().filter((a) => !a.disabled).length,
		openInvites: listInvites().filter((i) => inviteStatus(i) === 'offen').length,
		shared: sharedLoginEnabled(),
		pocketid: !!config.oidc,
		featuresOn: f.filter(Boolean).length,
		featuresTotal: f.length,
		ai: ai.map((x) => x.label),
		languages: config.recipeLanguages.map(langLabel),
		mealie: featureEnabled('mealie') && config.mealie ? new URL(config.mealie.url).host : null,
		backupAt: getSetting('last_backup_download') ?? null,
		nightlyAt: featureEnabled('nachtbackup') ? (nightlyCopies()[0]?.at ?? null) : null,
		stock: backupStats(),
		version: __APP_VERSION__
	};
}

/** Beim Herunterladen merken, damit die Übersicht „zuletzt“ zeigen kann */
export const noteBackupDownload = () => setSetting('last_backup_download', new Date().toISOString());
