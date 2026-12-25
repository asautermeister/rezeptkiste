import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import Database from 'better-sqlite3';
import { config } from './config.ts';
import { activeTokenHashes, installationId } from './api.ts';
import { closeDb, db, SCHEMA_VERSION } from './db.ts';
import { jobsBusy } from './jobs.ts';
import { oidcOnly } from './oidc.ts';
import { restorePublicState, savePublicState } from './public.ts';
import { invalidateSettings } from './settings.ts';
import { resetSetupState } from './setup.ts';
import { extractTarEntry, readTarIndex, TAR_END, tarHeader, tarPadding } from './tar.ts';

/**
 * Backup zum Herunterladen und Wiedereinspielen (Verwaltung).
 *
 * Format: unkomprimiertes tar (Fotos sind schon komprimiert) mit
 *   manifest.json   – Programm, Datenbank-Version, Anzahl Rezepte/Fotos
 *   rezeptkiste.db  – konsistente Kopie der Datenbank
 *   photos/<ordner>/<datei>
 *
 * Alles Zwischenzeitliche liegt unter DATA_DIR/.backup (der Container ist read-only, /tmp ist RAM).
 * Einspielen: Upload in Stücken → prüfen → Datenbank in einem Rutsch tauschen. Die alte Datenbank
 * bleibt als .backup/vorher-<zeit>.db liegen (nur die jeweils letzte).
 */

const WORK = () => path.join(config.dataDir, '.backup');
const PHOTO_DIRS = /^photos\/(orig|thumb|view)\/[A-Za-z0-9][A-Za-z0-9._-]{0,90}$/;
export const MAX_UPLOAD = 20 * 1024 ** 3;

/** Arbeitsordner für Zwischenstände (wird bei Bedarf angelegt) */
export const workDir = () => work();

function work(sub = '') {
	const d = path.join(WORK(), sub);
	fs.mkdirSync(d, { recursive: true });
	return d;
}

const count = (sql: string) => (db().prepare(sql).get() as { n: number }).n;

export function backupStats() {
	return { recipes: count('SELECT COUNT(*) AS n FROM recipes'), photos: count('SELECT COUNT(*) AS n FROM photos') };
}

function listPhotos(root: string, only?: (file: string) => boolean): { name: string; file: string; size: number; mtime: number }[] {
	const out: { name: string; file: string; size: number; mtime: number }[] = [];
	for (const dir of ['orig', 'thumb', 'view']) {
		const abs = path.join(root, dir);
		if (!fs.existsSync(abs)) continue;
		for (const f of fs.readdirSync(abs)) {
			const name = `photos/${dir}/${f}`;
			if (!PHOTO_DIRS.test(name) || (only && !only(f))) continue;
			const st = fs.statSync(path.join(abs, f));
			if (st.isFile()) out.push({ name, file: path.join(abs, f), size: st.size, mtime: st.mtimeMs });
		}
	}
	return out;
}

/** Backup als Datenstrom: erst konsistente Kopie der Datenbank, dann alles als tar. */
export async function backupStream(): Promise<{ stream: ReadableStream; name: string }> {
	const snap = path.join(work(), `export-${crypto.randomBytes(6).toString('hex')}.db`);
	await db().backup(snap);
	const day = new Date().toISOString().slice(0, 10);
	return archive(snap, {
		schema: SCHEMA_VERSION,
		...backupStats(),
		created: new Date(),
		photoRoot: config.photoDir,
		name: `rezeptkiste-backup-${day}.tar`,
		clean: () => fs.rmSync(snap, { force: true })
	});
}

interface ArchiveOptions {
	schema: number;
	recipes: number;
	photos: number;
	created: Date;
	/** Ordner mit orig/, thumb/, view/ */
	photoRoot: string;
	only?: (file: string) => boolean;
	name: string;
	/** Kopie der Datenbank wegräumen, auch bei Abbruch des Downloads */
	clean: () => void;
}

/** Kopie der Datenbank und Fotos als tar-Datenstrom */
export function archive(snap: string, o: ArchiveOptions): { stream: ReadableStream; name: string } {
	const manifest = Buffer.from(
		JSON.stringify(
			{ app: 'rezeptkiste', format: 1, created: o.created.toISOString(), schema: o.schema, recipes: o.recipes, photos: o.photos },
			null,
			2
		)
	);
	const photos = listPhotos(o.photoRoot, o.only);
	async function* parts() {
		try {
			yield tarHeader('manifest.json', manifest.length);
			yield manifest;
			yield tarPadding(manifest.length);
			const dbSize = fs.statSync(snap).size;
			yield tarHeader('rezeptkiste.db', dbSize);
			for await (const chunk of fs.createReadStream(snap)) yield chunk as Buffer;
			yield tarPadding(dbSize);
			for (const p of photos) {
				// Foto zwischendurch gelöscht? Dann auslassen.
				if (!fs.existsSync(p.file)) continue;
				const size = fs.statSync(p.file).size;
				yield tarHeader(p.name, size, p.mtime);
				let sent = 0;
				for await (const chunk of fs.createReadStream(p.file, { end: size - 1 })) {
					sent += (chunk as Buffer).length;
					yield chunk as Buffer;
				}
				if (sent < size) yield Buffer.alloc(size - sent);
				yield tarPadding(size);
			}
			yield TAR_END;
		} finally {
			o.clean();
		}
	}
	return { stream: Readable.toWeb(Readable.from(parts())) as ReadableStream, name: o.name };
}

// ---------------------------------------------------------------------------
// Hochladen in Stücken

const ID = /^[a-f0-9]{24}$/;

function uploadFile(id: string) {
	if (!ID.test(id)) throw new BackupError('Ungültige Upload-Kennung.');
	return path.join(work('upload'), `${id}.tar`);
}

/** Ein Stück anhängen. Ohne id beginnt ein neuer Upload (alte Reste werden aufgeräumt). */
export function appendChunk(id: string | null, offset: number, chunk: Buffer) {
	if (!id) {
		if (offset !== 0) throw new Error('Upload muss bei 0 beginnen.');
		const dir = work('upload');
		for (const f of fs.readdirSync(dir)) {
			const p = path.join(dir, f);
			if (Date.now() - fs.statSync(p).mtimeMs > 6 * 3600_000) fs.rmSync(p, { force: true });
		}
		id = crypto.randomBytes(12).toString('hex');
		fs.writeFileSync(uploadFile(id), '');
	}
	const file = uploadFile(id);
	if (!fs.existsSync(file)) throw new Error('Upload nicht gefunden – bitte neu starten.');
	const size = fs.statSync(file).size;
	if (size !== offset) throw new Error(`Upload-Stück passt nicht (erwartet ab ${size}).`);
	if (size + chunk.length > MAX_UPLOAD) throw new Error('Backup ist zu groß.');
	fs.appendFileSync(file, chunk);
	return { id, size: size + chunk.length };
}

// ---------------------------------------------------------------------------
// Prüfen und Einspielen

export class BackupError extends Error {}

function hasTable(d: Database.Database, t: string) {
	return !!d.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(t);
}
function hasColumn(d: Database.Database, t: string, c: string) {
	return (d.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).some((x) => x.name === c);
}

/** Datenbank aus dem Backup prüfen – bevor irgendetwas an den laufenden Daten passiert. */
function checkDb(file: string) {
	let d: Database.Database;
	try {
		d = new Database(file, { readonly: true, fileMustExist: true });
	} catch {
		throw new BackupError('Die Datenbank im Backup lässt sich nicht öffnen.');
	}
	try {
		let ok: string;
		try {
			ok = d.pragma('integrity_check', { simple: true }) as string;
		} catch {
			throw new BackupError('Die Datei im Backup ist keine gültige Datenbank.');
		}
		if (ok !== 'ok') throw new BackupError('Die Datenbank im Backup ist beschädigt.');
		const version = d.pragma('user_version', { simple: true }) as number;
		if (version > SCHEMA_VERSION) throw new BackupError('Das Backup stammt aus einer neueren Version der Rezeptkiste – bitte erst aktualisieren.');
		for (const t of ['recipes', 'recipe_content', 'photos', 'recipe_photos', 'persons', 'jobs']) {
			if (!hasTable(d, t)) throw new BackupError('Das ist keine Datenbank der Rezeptkiste.');
		}
		// Forks zählen Migrationen womöglich anders: Stimmen die Spuren nicht, ablehnen statt falsch zu migrieren
		if (
			(version >= 7 && !hasColumn(d, 'persons', 'theme')) ||
			(version >= 8 && !hasColumn(d, 'persons', 'oidc_sub')) ||
			(version >= 9 && !hasTable(d, 'mealie_imports')) ||
			(version >= 10 && !hasColumn(d, 'persons', 'lang')) ||
			(version >= 11 && !hasTable(d, 'bakes')) ||
			(version >= 12 && !hasColumn(d, 'persons', 'ui_lang')) ||
			(version >= 13 && !hasTable(d, 'plan_entries')) ||
			(version >= 14 && !hasTable(d, 'shopping_lists')) ||
			(version >= 15 && !hasTable(d, 'api_tokens')) ||
			(version >= 16 && !hasTable(d, 'recipe_imports')) ||
			(version >= 17 && !hasColumn(d, 'recipes', 'public_at'))
		) {
			throw new BackupError('Das Backup stammt aus einer anderen Variante der Rezeptkiste und passt nicht zu dieser Datenbank-Version.');
		}
		if (version < 4) throw new BackupError('Das Backup ist zu alt (noch ohne Benutzerkonten).');
		// Danach muss sich noch jemand als Admin anmelden können
		const onlyRestored = hasTable(d, 'settings')
			? ['1', 'true'].includes((d.prepare(`SELECT value FROM settings WHERE key = 'env:OIDC_ONLY'`).get() as { value: string } | undefined)?.value ?? '')
			: false;
		const needOidc = oidcOnly() || onlyRestored;
		const loginCol = version >= 8 ? (needOidc ? 'oidc_sub IS NOT NULL' : '(password_hash IS NOT NULL OR oidc_sub IS NOT NULL)') : 'password_hash IS NOT NULL';
		if (needOidc && version < 8) throw new BackupError('Im Backup kann sich niemand über PocketID anmelden.');
		const admins = (d.prepare(`SELECT COUNT(*) AS n FROM persons WHERE role = 'admin' AND disabled = 0 AND ${loginCol}`).get() as { n: number }).n;
		if (!admins) {
			throw new BackupError(
				needOidc
					? 'Im Backup gibt es keinen Admin, der mit PocketID verknüpft ist – danach käme niemand mehr in die Verwaltung.'
					: 'Im Backup gibt es keinen Admin mit eigenem Zugang – danach käme niemand mehr in die Verwaltung.'
			);
		}
		return {
			version,
			recipes: (d.prepare('SELECT COUNT(*) AS n FROM recipes').get() as { n: number }).n,
			photos: (d.prepare('SELECT COUNT(*) AS n FROM photos').get() as { n: number }).n
		};
	} finally {
		d.close();
	}
}

const sessionMax = (d: Database.Database) => (d.prepare('SELECT COALESCE(MAX(session_version), 0) AS n FROM persons').get() as { n: number }).n;

/** Hochgeladenes Backup prüfen und einspielen. Danach sind alle abgemeldet. */
export async function restoreUpload(id: string) {
	const file = uploadFile(id);
	if (!fs.existsSync(file)) throw new BackupError('Upload nicht gefunden – bitte neu hochladen.');
	const stage = path.join(work('stage'), id);
	fs.rmSync(stage, { recursive: true, force: true });
	fs.mkdirSync(stage, { recursive: true });
	try {
		let entries;
		try {
			entries = await readTarIndex(file);
		} catch (err) {
			throw new BackupError(err instanceof Error ? err.message : 'Datei ist kein gültiges Backup.');
		}
		const manifestEntry = entries.find((e) => e.name === 'manifest.json');
		const dbEntry = entries.find((e) => e.name === 'rezeptkiste.db');
		if (!manifestEntry || !dbEntry) throw new BackupError('Datei ist kein Backup der Rezeptkiste (manifest.json oder Datenbank fehlt).');
		for (const e of entries) {
			if (e.name !== 'manifest.json' && e.name !== 'rezeptkiste.db' && !PHOTO_DIRS.test(e.name)) {
				throw new BackupError(`Backup enthält nicht erlaubten Eintrag: ${e.name.slice(0, 80)}`);
			}
		}
		await extractTarEntry(file, manifestEntry, path.join(stage, 'manifest.json'));
		let manifest: { app?: string };
		try {
			manifest = JSON.parse(fs.readFileSync(path.join(stage, 'manifest.json'), 'utf8'));
		} catch {
			throw new BackupError('manifest.json im Backup ist ungültig.');
		}
		if (manifest.app !== 'rezeptkiste') throw new BackupError('Datei ist kein Backup der Rezeptkiste.');

		// Platz: entpackte Datenbank + Fotos, die noch fehlen
		const photoEntries = entries.filter((e) => e.name.startsWith('photos/'));
		const missing = photoEntries.filter((e) => !fs.existsSync(path.join(config.dataDir, e.name)));
		const need = dbEntry.size + missing.reduce((s, e) => s + e.size, 0) + 50 * 1024 ** 2;
		const free = fs.statfsSync(config.dataDir);
		if (free.bavail * free.bsize < need) throw new BackupError('Zu wenig freier Speicherplatz für das Einspielen.');

		const stagedDb = path.join(stage, 'rezeptkiste.db');
		await extractTarEntry(file, dbEntry, stagedDb);
		const info = checkDb(stagedDb);

		// Fotos: Dateiname = Inhalt, darum nur fehlende ergänzen, nie löschen
		for (const e of missing) {
			const target = path.join(config.dataDir, e.name);
			fs.mkdirSync(path.dirname(target), { recursive: true });
			await extractTarEntry(file, e, `${target}.part`);
			fs.renameSync(`${target}.part`, target);
		}

		if (jobsBusy()) throw new BackupError('Gerade läuft noch eine Rezept-Erkennung oder ein Import – bitte warten und dann erneut einspielen.');

		// Ab hier ohne await: Keine andere Anfrage kommt dazwischen.
		const live = config.dbPath;
		const before = path.join(work(), `vorher-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
		for (const f of fs.readdirSync(WORK())) if (f.startsWith('vorher-')) fs.rmSync(path.join(WORK(), f), { force: true });
		const oldMax = sessionMax(db());
		const oldTokens = activeTokenHashes();
		const oldInstallation = installationId();
		const oldPublic = savePublicState();
		closeDb();
		fs.renameSync(live, before);
		for (const ext of ['-wal', '-shm']) fs.rmSync(live + ext, { force: true });
		try {
			fs.renameSync(stagedDb, live);
			const d = db(); // öffnet neu und zieht ältere Backups auf den aktuellen Stand
			// Alte Sitzungen und Einladungen aus dem Backup dürfen nicht wieder gültig werden
			d.prepare('UPDATE persons SET session_version = ?').run(Math.max(oldMax, sessionMax(d)) + 1);
			d.prepare(`UPDATE invites SET revoked_at = datetime('now') WHERE used_at IS NULL AND revoked_at IS NULL`).run();
			// Backups vor Datenbank-Version 15 haben noch keine Kennung – dann bleibt die dieses Servers
			if (info.version < 15) d.prepare(`UPDATE settings SET value = ? WHERE key = 'installation_id'`).run(oldInstallation);
			// Zugriffstokens: Nur was bis eben galt, gilt weiter – inzwischen widerrufene kommen nicht zurück
			d.prepare('DELETE FROM api_tokens WHERE hash NOT IN (SELECT value FROM json_each(?))').run(JSON.stringify(oldTokens));
			// Öffentlich bleibt nur, was es bis eben war
			restorePublicState(oldPublic);
			d.prepare(`UPDATE jobs SET status = 'error', error = 'Durch Backup ersetzt', finished_at = datetime('now') WHERE status IN ('queued', 'running')`).run();
		} catch (err) {
			// Zurück zum alten Stand
			closeDb();
			fs.rmSync(live, { force: true });
			for (const ext of ['-wal', '-shm']) fs.rmSync(live + ext, { force: true });
			fs.renameSync(before, live);
			db();
			throw new BackupError(`Einspielen fehlgeschlagen, alter Stand bleibt: ${err instanceof Error ? err.message : err}`);
		}
		invalidateSettings();
		resetSetupState();
		console.log(`Backup eingespielt: ${info.recipes} Rezepte, ${info.photos} Fotos (vorheriger Stand: ${path.basename(before)})`);
		return { recipes: info.recipes, photos: info.photos, addedPhotos: missing.length };
	} finally {
		fs.rmSync(stage, { recursive: true, force: true });
		fs.rmSync(file, { force: true });
	}
}
