/**
 * Backvorgänge: Wer ein Rezept „backen“ startet, bekommt einen Ablauf aus Phasen mit Countdown.
 * In der App sieht jeder nur die eigenen; die Schnittstelle liefert laufende Phasen aller Personen (api-data.ts). Abgeschlossene Backvorgänge werden gelöscht oder als Backprotokoll
 * aufgehoben. Zeiten sind Millisekunden (Date.now()), damit der Browser einfach rechnen kann.
 */
import { db } from './db.ts';

export interface BakePhase {
	position: number;
	step: number | null;
	label: string;
	seconds: number;
	started_at: number | null;
	ends_at: number | null;
	done_at: number | null;
}

export interface Bake {
	id: number;
	recipe_id: number | null;
	title: string;
	status: 'running' | 'done';
	note: string | null;
	started_at: number;
	finished_at: number | null;
	phases: BakePhase[];
	photos: number[];
	/** Bild für die Kachel: letztes eigenes Foto, sonst das des Rezepts */
	thumb_photo_id: number | null;
}

interface BakeRow extends Omit<Bake, 'phases' | 'photos' | 'thumb_photo_id'> {
	recipe_thumb: number | null;
}

const SELECT = `
	SELECT b.id, b.recipe_id, b.title, b.status, b.note, b.started_at, b.finished_at,
		COALESCE(r.dish_photo_id,
			(SELECT rp.photo_id FROM recipe_photos rp JOIN photos p ON p.id = rp.photo_id
				WHERE rp.recipe_id = r.id AND p.mime <> 'application/pdf' ORDER BY rp.position LIMIT 1)) AS recipe_thumb
	FROM bakes b LEFT JOIN recipes r ON r.id = b.recipe_id`;

function withDetails(rows: BakeRow[]): Bake[] {
	const phases = db().prepare('SELECT position, step, label, seconds, started_at, ends_at, done_at FROM bake_phases WHERE bake_id = ? ORDER BY position');
	const photos = db().prepare('SELECT photo_id FROM bake_photos WHERE bake_id = ? ORDER BY position, rowid');
	return rows.map(({ recipe_thumb, ...b }) => {
		const ph = (photos.all(b.id) as { photo_id: number }[]).map((p) => p.photo_id);
		return { ...b, phases: phases.all(b.id) as BakePhase[], photos: ph, thumb_photo_id: ph.at(-1) ?? recipe_thumb };
	});
}

/** Laufende Phase: gestartet, noch nicht erledigt. undefined = alle erledigt. */
export const currentPhase = (b: Pick<Bake, 'phases'>) => b.phases.find((p) => p.started_at !== null && p.done_at === null);

export function startBake(personId: number, recipeId: number, title: string, phases: { step: number; label: string; seconds: number }[]) {
	if (!phases.length) throw new Error('Mindestens eine Phase auswählen.');
	const now = Date.now();
	return db().transaction(() => {
		const { id } = db()
			.prepare('INSERT INTO bakes (recipe_id, person_id, title, started_at) VALUES (?, ?, ?, ?) RETURNING id')
			.get(recipeId, personId, title, now) as { id: number };
		const ins = db().prepare(
			'INSERT INTO bake_phases (bake_id, position, step, label, seconds, started_at, ends_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
		);
		phases.forEach((p, i) => ins.run(id, i, p.step, p.label, p.seconds, i === 0 ? now : null, i === 0 ? now + p.seconds * 1000 : null));
		return id;
	})();
}

/** Ein Backvorgang – nur für die Person, die ihn gestartet hat. */
export function getBake(id: number, personId: number): Bake | null {
	const row = db().prepare(`${SELECT} WHERE b.id = ? AND b.person_id = ?`).get(id, personId) as BakeRow | undefined;
	return row ? withDetails([row])[0] : null;
}

export function runningBakes(personId: number): Bake[] {
	return withDetails(db().prepare(`${SELECT} WHERE b.person_id = ? AND b.status = 'running' ORDER BY b.started_at`).all(personId) as BakeRow[]);
}

/** Backprotokoll: aufgehobene Backvorgänge, neueste zuerst; optional nur eines Rezepts */
export function bakeLog(personId: number, recipeId?: number): Bake[] {
	const rows = recipeId
		? db().prepare(`${SELECT} WHERE b.person_id = ? AND b.status = 'done' AND b.recipe_id = ? ORDER BY b.finished_at DESC`).all(personId, recipeId)
		: db().prepare(`${SELECT} WHERE b.person_id = ? AND b.status = 'done' ORDER BY b.finished_at DESC`).all(personId);
	return withDetails(rows as BakeRow[]);
}

export function bakeLogCount(personId: number, recipeId: number) {
	return (db().prepare(`SELECT count(*) AS n FROM bakes WHERE person_id = ? AND recipe_id = ? AND status = 'done'`).get(personId, recipeId) as { n: number }).n;
}

/** Laufende Phase abschließen und die nächste ab jetzt starten. */
export function nextPhase(b: Bake) {
	const cur = currentPhase(b);
	if (!cur) return;
	const now = Date.now();
	const next = b.phases.find((p) => p.position > cur.position);
	db().transaction(() => {
		db().prepare('UPDATE bake_phases SET done_at = ? WHERE bake_id = ? AND position = ?').run(now, b.id, cur.position);
		if (next) {
			db()
				.prepare('UPDATE bake_phases SET started_at = ?, ends_at = ? WHERE bake_id = ? AND position = ?')
				.run(now, now + next.seconds * 1000, b.id, next.position);
		}
	})();
}

/** Restzeit der laufenden Phase neu setzen (Teig braucht länger oder ist schneller). */
export function setRemaining(b: Bake, seconds: number) {
	const cur = currentPhase(b);
	if (!cur || cur.started_at === null) return;
	const ends = Date.now() + seconds * 1000;
	db()
		.prepare('UPDATE bake_phases SET ends_at = ?, seconds = ? WHERE bake_id = ? AND position = ?')
		.run(ends, Math.round((ends - cur.started_at) / 1000), b.id, cur.position);
}

export function addBakePhoto(bakeId: number, photoId: number) {
	db()
		.prepare('INSERT OR IGNORE INTO bake_photos (bake_id, photo_id, position) VALUES (?, ?, (SELECT COALESCE(max(position), -1) + 1 FROM bake_photos WHERE bake_id = ?))')
		.run(bakeId, photoId, bakeId);
}

/** Foto vom Backvorgang lösen – das Foto selbst bleibt (Originale gehen nie verloren). */
export function removeBakePhoto(bakeId: number, photoId: number) {
	db().prepare('DELETE FROM bake_photos WHERE bake_id = ? AND photo_id = ?').run(bakeId, photoId);
}

export function setBakeNote(bakeId: number, note: string | null) {
	db().prepare('UPDATE bakes SET note = ? WHERE id = ?').run(note, bakeId);
}

/** Abschließen: ins Backprotokoll oder weg damit. */
export function finishBake(bakeId: number, keep: boolean) {
	if (!keep) return deleteBake(bakeId);
	const now = Date.now();
	db().transaction(() => {
		db().prepare('UPDATE bake_phases SET done_at = ? WHERE bake_id = ? AND started_at IS NOT NULL AND done_at IS NULL').run(now, bakeId);
		db().prepare(`UPDATE bakes SET status = 'done', finished_at = ? WHERE id = ?`).run(now, bakeId);
	})();
}

export function deleteBake(bakeId: number) {
	db().prepare('DELETE FROM bakes WHERE id = ?').run(bakeId);
}
