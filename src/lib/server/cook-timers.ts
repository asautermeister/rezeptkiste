/**
 * Koch-Timer aus den Rezeptschritten. Sie laufen im Browser; der meldet sie hierher, damit die Schnittstelle
 * sie zeigen kann. Gespeichert wird nur, solange ein gültiges Token den Bereich „kochen“ lesen darf.
 */
import type { TimerReport } from '#lib/timer-report.ts';
import { activeTokenScopes } from './api.ts';
import { db } from './db.ts';
import { featureEnabled } from './features.ts';

/** So lange bleibt ein abgelaufener Timer stehen, wenn niemand ihn ausschaltet (z. B. weil das Handy aus ist) */
const KEEP_MS = 10 * 60_000;
/** Mehr Timer gleichzeitig behält der Server je Person nicht */
const MAX_PER_PERSON = 20;
const MAX_LEFT_MS = 48 * 3600_000;
/** Kommt dieselbe Meldung noch einmal, schwankt das Ende nur um die Laufzeit der Anfrage */
const SAME_MS = 3000;

/** Sollen die Browser ihre Timer melden? */
export const cookTimersWanted = () => featureEnabled('api') && activeTokenScopes().has('kochen');

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const whole = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isKey = (v: unknown): v is string => typeof v === 'string' && /^[\d-]{1,80}$/.test(v);

/** Meldung prüfen; null = ungültig */
export function parseReport(body: unknown): TimerReport | null {
	if (!isObject(body) || !Array.isArray(body.running) || !Array.isArray(body.stopped)) return null;
	const { running, stopped } = body;
	if (running.length > MAX_PER_PERSON || stopped.length > 100 || !stopped.every(isKey)) return null;
	const ok = running.every(
		(t) => isObject(t) && isKey(t.id) && whole(t.recipe, 1, Number.MAX_SAFE_INTEGER) && whole(t.step, 1, 1000) && whole(t.seconds, 1, 48 * 3600) && whole(t.left, 0, MAX_LEFT_MS)
	);
	return ok ? { running: running as TimerReport['running'], stopped } : null;
}

/** Restzeit statt Uhrzeit: Eine falsch gehende Uhr im Handy verschiebt so nichts. */
export function saveReport(personId: number, report: TimerReport) {
	const now = Date.now();
	db().transaction(() => {
		cleanUp(now);
		const remove = db().prepare('DELETE FROM cook_timers WHERE person_id = ? AND key = ?');
		for (const key of report.stopped) remove.run(personId, key);
		// Gelöschte Rezepte überspringen, statt die ganze Meldung abzulehnen
		const save = db().prepare(
			`INSERT INTO cook_timers (person_id, key, recipe_id, step, seconds, started_at, ends_at)
			 SELECT ?, ?, id, ?, ?, ?, ? FROM recipes WHERE id = ?
			 ON CONFLICT (person_id, key) DO UPDATE SET ends_at = excluded.ends_at WHERE abs(excluded.ends_at - ends_at) > ${SAME_MS}`
		);
		for (const t of report.running) save.run(personId, t.id, t.step, t.seconds, now, now + t.left, t.recipe);
		db()
			.prepare(`DELETE FROM cook_timers WHERE person_id = ? AND id NOT IN (SELECT id FROM cook_timers WHERE person_id = ? ORDER BY id DESC LIMIT ${MAX_PER_PERSON})`)
			.run(personId, personId);
	})();
}

/** Läuft regelmäßig: Darf kein Token mehr Koch-Timer lesen, soll auch nichts davon gespeichert bleiben. */
export function tidyCookTimers() {
	try {
		if (cookTimersWanted()) cleanUp();
		else db().prepare('DELETE FROM cook_timers').run();
	} catch (err) {
		console.error('Koch-Timer aufräumen:', err);
	}
}

export function cleanUp(now = Date.now()) {
	db().prepare('DELETE FROM cook_timers WHERE ends_at < ?').run(now - KEEP_MS);
}
