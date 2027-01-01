import { normalizeLang, sourceLang } from '#lib/languages.ts';
import { TAG_VERSION } from '#lib/tags.ts';
import { tidyCookTimers } from './cook-timers.ts';
import { db } from './db.ts';
import { ChainError } from './extractor/chain.ts';
import { batchExtractor, extractor } from './extractor/index.ts';
import { UnavailableError } from './extractor/types.ts';
import { getPhoto, isPdf, photoForExtraction, savePhoto } from './photos.ts';
import {
	applyClassification,
	applyEstimate,
	attachPhotos,
	correctOriginalLang,
	missingLanguages,
	recipesToTranslate,
	saveTranslation,
	translationSource,
	createImportRecipe,
	createPendingRecipe,
	extractedToInput,
	recipesToClassify,
	recipesToEstimate,
	saveRecipe,
	setDishPhoto,
	setRecipeStatus
} from './recipes.ts';
import { importMealieRecipe, isImported, listMealieRecipes } from './mealie.ts';
import { ImportError, loadImage, loadRecipePage, type PdfLink } from './webimport.ts';

interface JobRow {
	id: number;
	type: 'extract' | 'import' | 'classify' | 'times' | 'mealie' | 'translate';
	recipe_id: number | null;
	payload: string;
	attempts: number;
}

interface ExtractPayload {
	photoIds: number[];
	createdBy: string;
	cookbook?: string | null;
	page?: string | null;
	/** „Rezept von“, beim Hochladen angegeben; die Erkennung darf es überschreiben, wenn es auf der Vorlage steht */
	origin?: string | null;
}

interface ImportPayload {
	/** Seite, die geladen wird – oder nur Quelle, wenn `text` eingefügt wurde */
	url: string | null;
	/** von Hand eingefügter Rezepttext (z. B. wenn die Seite automatische Abrufe sperrt) */
	text?: string | null;
	/** schon beim Absenden geladene Seite – dann wird sie im Job nicht noch einmal abgerufen */
	page?: { text: string; author: string | null; siteName: string | null; imageUrl: string | null };
	createdBy: string;
}

export const MAX_PASTE_CHARS = 30_000;

/** So oft darf ein Job angefangen werden, bevor er nach einem Neustart aufgegeben wird. */
const MAX_ATTEMPTS = 3;

/** So lange wartet „Rezept von einer Webseite“ auf die KI, bevor es im Hintergrund weitergeht. */
const IMPORT_WAIT_MS = 20_000;

/** Letzte Übernahme eines Rezepts, um sie mit demselben Inhalt zu wiederholen. */
function lastImport(recipeId: number): ImportPayload | null {
	const row = db()
		.prepare(`SELECT payload FROM jobs WHERE recipe_id = ? AND type = 'import' ORDER BY id DESC LIMIT 1`)
		.get(recipeId) as { payload: string } | undefined;
	return row ? (JSON.parse(row.payload) as ImportPayload) : null;
}

export function canRetry(recipeId: number, photoCount: number) {
	return photoCount > 0 || lastImport(recipeId) !== null;
}

export function enqueueImport(recipeId: number, payload: ImportPayload) {
	db()
		.prepare(`INSERT INTO jobs (type, recipe_id, payload) VALUES ('import', ?, ?)`)
		.run(recipeId, JSON.stringify(payload));
	kick();
}

export function enqueueExtraction(recipeId: number, payload: ExtractPayload) {
	db()
		.prepare(`INSERT INTO jobs (type, recipe_id, payload) VALUES ('extract', ?, ?)`)
		.run(recipeId, JSON.stringify(payload));
	kick();
}

/**
 * Link auf ein PDF (siehe `PdfLink`): als Vorlage speichern und wie ein hochgeladenes PDF erkennen
 * lassen. Die Adresse bleibt als Quelle am Rezept. Fehler (zu groß, zu viele Seiten) als `ImportError`.
 */
export async function importPdfLink(link: PdfLink, createdBy: string): Promise<number> {
	let photoId: number;
	try {
		photoId = (await savePhoto(link.file, { uploadedBy: createdBy, allowPdf: true })).id;
	} catch (err) {
		throw new ImportError(err instanceof Error ? err.message : 'Das PDF konnte nicht gespeichert werden.');
	}
	const recipeId = createImportRecipe(link.url, createdBy);
	attachPhotos(recipeId, [photoId]);
	console.log(`PDF von ${link.url}: Rezept ${recipeId}, Erkennung im Hintergrund`);
	enqueueExtraction(recipeId, { photoIds: [photoId], createdBy });
	return recipeId;
}

/** Erkennung für ein bestehendes Rezept erneut anstoßen (z. B. nach Fehler). */
export function retryExtraction(recipeId: number, by: string) {
	const photoIds = (
		db().prepare('SELECT photo_id FROM recipe_photos WHERE recipe_id = ? ORDER BY position').all(recipeId) as {
			photo_id: number;
		}[]
	).map((r) => r.photo_id);
	const { source_text, origin, source_url } = db()
		.prepare('SELECT source_text, origin, source_url FROM recipes WHERE id = ?')
		.get(recipeId) as { source_text: string | null; origin: string | null; source_url: string | null };
	setRecipeStatus(recipeId, 'processing');
	if (photoIds.length === 0) {
		const last = lastImport(recipeId);
		if (last || source_url) {
			enqueueImport(recipeId, {
				url: last?.text || last?.page ? last.url : source_url,
				text: last?.text ?? null,
				page: last?.page,
				createdBy: by
			});
			return;
		}
	}
	enqueueExtraction(recipeId, { photoIds, createdBy: by, cookbook: source_text, origin });
}

async function runExtract(job: JobRow) {
	const payload = JSON.parse(job.payload) as ExtractPayload;
	const recipeId = job.recipe_id!;
	const photos = payload.photoIds.map((id) => {
		const p = getPhoto(id);
		if (!p) throw new Error(`Foto ${id} fehlt`);
		return p;
	});
	const images = await Promise.all(photos.map(photoForExtraction));
	const ex = extractor();
	const out = await ex.extract(images, { cookbook: payload.cookbook, page: payload.page });

	db()
		.prepare(
			`UPDATE jobs SET provider = ?, model = ?, tokens_in = ?, tokens_out = ?, result = ? WHERE id = ?`
		)
		.run(out.provider, out.model, out.tokensIn ?? null, out.tokensOut ?? null, JSON.stringify(out.raw ?? out.result), job.id);

	const { recipes, uncertain } = out.result;
	if (recipes.length === 0) {
		setRecipeStatus(recipeId, 'error', photos.some(isPdf) ? 'In der Vorlage wurde kein Rezept erkannt.' : 'Auf den Fotos wurde kein Rezept erkannt.');
		return;
	}
	const hint = uncertain.length ? `Schwer lesbar: ${uncertain.join('; ')}` : null;
	recipes.forEach((r, i) => {
		const id = i === 0 ? recipeId : createPendingRecipe(payload.photoIds, payload.createdBy, payload.origin ?? null);
		const source = [payload.cookbook, payload.page ? `S. ${payload.page}` : null].filter(Boolean).join(', ');
		const input = extractedToInput(r, source || null);
		input.origin = input.origin || payload.origin || null;
		if (hint) input.notes = [input.notes, `⚠ ${hint}`].filter(Boolean).join('\n\n');
		saveRecipe(id, input, { status: 'review', by: payload.createdBy, lang: sourceLang(r.source_lang), tagsVersion: TAG_VERSION, imported: { text: null } });
		enqueueTranslation(id);
	});
}

type ImportPage = { url: string | null; text: string; author: string | null; siteName: string | null; imageUrl: string | null };
type Extracted = Awaited<ReturnType<ReturnType<typeof extractor>['extractText']>>;

/** Text für die Übernahme: eingefügt, schon geladen oder jetzt von der Seite geholt. */
async function importPage(payload: ImportPayload): Promise<ImportPage> {
	if (payload.text) {
		const host = payload.url ? new URL(payload.url).hostname.replace(/^www\./, '') : null;
		console.log(`Import aus eingefügtem Text, ${payload.text.length} Zeichen${payload.url ? ` (${payload.url})` : ''}`);
		return { url: payload.url, text: payload.text, author: null, siteName: host, imageUrl: null };
	}
	if (payload.page) {
		console.log(`Import ${payload.url}: ${payload.page.text.length} Zeichen (beim Absenden geladen)`);
		return { url: payload.url, ...payload.page };
	}
	if (payload.url) {
		const page = await loadRecipePage(payload.url);
		console.log(`Import ${page.url}: ${page.text.length} Zeichen`);
		return page;
	}
	throw new Error('Weder Link noch Text angegeben.');
}

const noRecipeText = (payload: ImportPayload) =>
	payload.text ? 'Im eingefügten Text wurde kein Rezept gefunden.' : 'Auf der Seite wurde kein Rezept gefunden.';

function recordExtraction(jobId: number, out: Extracted) {
	db()
		.prepare(`UPDATE jobs SET provider = ?, model = ?, tokens_in = ?, tokens_out = ?, result = ? WHERE id = ?`)
		.run(out.provider, out.model, out.tokensIn ?? null, out.tokensOut ?? null, JSON.stringify(out.raw ?? out.result), jobId);
}

function saveImported(recipeId: number, r: Extracted['result']['recipes'][number], page: ImportPage, by: string) {
	const input = extractedToInput(r, null);
	input.source_url = page.url;
	input.origin = input.origin || page.author || page.siteName;
	saveRecipe(recipeId, input, { status: 'review', by, lang: sourceLang(r.source_lang), tagsVersion: TAG_VERSION, imported: { text: page.text } });
	enqueueTranslation(recipeId);
}

/** Bild der Seite als Gericht-Foto übernehmen – nur Zugabe, Fehler werden bloß protokolliert. */
async function importImage(recipeId: number, page: ImportPage, by: string) {
	if (!page.imageUrl) return;
	try {
		const file = await loadImage(page.imageUrl);
		if (file) {
			const photo = await savePhoto(file, { kind: 'dish', uploadedBy: by });
			setDishPhoto(recipeId, photo.id, by);
		}
	} catch (err) {
		console.warn(`Import ${page.url}: Bild nicht übernommen:`, err instanceof Error ? err.message : err);
	}
}

function errorText(err: unknown) {
	if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
		return 'Zeitüberschreitung – die KI hat nicht rechtzeitig geantwortet.';
	}
	return err instanceof Error ? err.message : String(err);
}

/**
 * Link oder eingefügten Text gleich beim Absenden übernehmen. Ein Rezept entsteht nur, wenn
 * die Seite geladen und darin ein Rezept erkannt wurde – sonst `ImportError` mit Meldung fürs Formular.
 * Das Bild der Seite kommt danach im Hintergrund dazu.
 *
 * Braucht die KI länger als IMPORT_WAIT_MS, entsteht das Rezept sofort im Status „in Verarbeitung“
 * und die Erkennung läuft im Hintergrund weiter – sonst bricht der Reverse Proxy die Anfrage ab
 * (z. B. nginx nach 60 s), obwohl die App weiterarbeitet.
 */
export async function importNow(payload: ImportPayload): Promise<number> {
	const page = await importPage(payload);
	const extraction = extractor().extractText(page.text, { url: page.url });
	extraction.catch(() => {}); // Fehler werden unten bzw. in continueImport behandelt
	let timer: NodeJS.Timeout | undefined;
	const waited = new Promise<'weiter'>((resolve) => {
		timer = setTimeout(() => resolve('weiter'), IMPORT_WAIT_MS);
	});
	let out: Extracted;
	try {
		const first = await Promise.race([extraction, waited]);
		if (first === 'weiter') return continueImport(payload, page, extraction);
		out = first;
	} catch (err) {
		console.error('Übernahme: Erkennung fehlgeschlagen:', err);
		throw new ImportError(`Die Erkennung ist fehlgeschlagen: ${errorText(err)} Bitte später noch einmal versuchen.`);
	} finally {
		clearTimeout(timer);
	}
	const r = out.result.recipes[0];
	if (!r) throw new ImportError(noRecipeText(payload));

	const recipeId = createImportRecipe(page.url, payload.createdBy);
	const job = db()
		.prepare(
			`INSERT INTO jobs (type, status, recipe_id, payload, attempts, finished_at)
			 VALUES ('import', 'done', ?, ?, 1, datetime('now')) RETURNING id`
		)
		.get(recipeId, JSON.stringify(payload)) as { id: number };
	recordExtraction(job.id, out);
	saveImported(recipeId, r, page, payload.createdBy);
	void importImage(recipeId, page, payload.createdBy);
	return recipeId;
}

/**
 * Die laufende Erkennung aus importNow im Hintergrund zu Ende bringen. Der Job steht dabei auf
 * `running` und enthält den geladenen Seitentext: Startet die App zwischendurch neu, setzt der
 * Worker ihn mit genau diesem Inhalt fort (runImport), ohne die Seite erneut zu laden.
 */
function continueImport(payload: ImportPayload, page: ImportPage, extraction: Promise<Extracted>): number {
	const recipeId = createImportRecipe(page.url, payload.createdBy);
	const stored: ImportPayload = payload.text
		? payload
		: { ...payload, page: { text: page.text, author: page.author, siteName: page.siteName, imageUrl: page.imageUrl } };
	const job = db()
		.prepare(
			`INSERT INTO jobs (type, status, recipe_id, payload, attempts) VALUES ('import', 'running', ?, ?, 1) RETURNING id`
		)
		.get(recipeId, JSON.stringify(stored)) as { id: number };
	console.log(`Job ${job.id} (import): Erkennung dauert länger, läuft im Hintergrund weiter, Rezept ${recipeId}`);

	void (async () => {
		try {
			const out = await extraction;
			recordExtraction(job.id, out);
			const r = out.result.recipes[0];
			if (r) {
				saveImported(recipeId, r, page, payload.createdBy);
				await importImage(recipeId, page, payload.createdBy);
			} else {
				setRecipeStatus(recipeId, 'error', noRecipeText(payload));
			}
			db().prepare(`UPDATE jobs SET status = 'done', finished_at = datetime('now') WHERE id = ?`).run(job.id);
			console.log(`Job ${job.id} fertig`);
		} catch (err) {
			const msg = errorText(err);
			console.error(`Job ${job.id} fehlgeschlagen:`, err);
			db().prepare(`UPDATE jobs SET status = 'error', error = ?, finished_at = datetime('now') WHERE id = ?`).run(msg, job.id);
			setRecipeStatus(recipeId, 'error', `Übernahme fehlgeschlagen: ${msg}`);
		}
	})();
	return recipeId;
}

/** Übernahme im Hintergrund – für „Erneut versuchen“ und nach einem Neustart während continueImport. */
async function runImport(job: JobRow) {
	const payload = JSON.parse(job.payload) as ImportPayload;
	const recipeId = job.recipe_id!;
	const page = await importPage(payload);
	const out = await extractor().extractText(page.text, { url: page.url });
	recordExtraction(job.id, out);

	const r = out.result.recipes[0];
	if (!r) {
		setRecipeStatus(recipeId, 'error', noRecipeText(payload));
		return;
	}
	saveImported(recipeId, r, page, payload.createdBy);
	await importImage(recipeId, page, payload.createdBy);
}

/** Läufe über alle Rezepte, denen etwas fehlt: Gang und Kategorien (classify) oder die Gesamtzeit (times) */
type BatchType = 'classify' | 'times';

const batchOpen = (type: BatchType) => !!db().prepare(`SELECT 1 FROM jobs WHERE type = ? AND status IN ('queued', 'running')`).get(type);

export function enqueueBatch(type: BatchType) {
	if (!batchOpen(type)) db().prepare(`INSERT INTO jobs (type, payload) VALUES (?, '{}')`).run(type);
	kick();
}

export function batchState(type: BatchType) {
	const row = db().prepare(`SELECT status, error FROM jobs WHERE type = ? ORDER BY id DESC LIMIT 1`).get(type) as { status: string; error: string | null } | undefined;
	return { running: batchOpen(type), error: row?.status === 'error' ? row.error : null };
}

// ---------------------------------------------------------------------------
// Übernahme aus Mealie

interface MealiePayload {
	createdBy: string;
	/** Mealie-IDs, die schon einmal fehlgeschlagen sind – in Folge-Jobs überspringen */
	failed?: string[];
}

export interface MealieProgress {
	total: number;
	imported: number;
	failed: number;
	lastError: string | null;
}

/** Je Job so viele Rezepte; danach reiht er sich hinten wieder ein, damit Foto-Erkennungen nicht warten. */
const MEALIE_BATCH = 20;

export function enqueueMealieImport(by: string) {
	if (mealieRunning()) return;
	db().prepare(`INSERT INTO jobs (type, payload) VALUES ('mealie', ?)`).run(JSON.stringify({ createdBy: by } satisfies MealiePayload));
	kick();
}

export function mealieRunning() {
	return !!db().prepare(`SELECT 1 FROM jobs WHERE type = 'mealie' AND status IN ('queued', 'running')`).get();
}

/** Stand des letzten Abgleichs (aus dem letzten fertigen Mealie-Job) */
export function lastMealieRun(): (MealieProgress & { status: string; finished_at: string | null }) | null {
	const row = db()
		.prepare(`SELECT status, error, result, finished_at FROM jobs WHERE type = 'mealie' AND status IN ('done', 'error') ORDER BY id DESC LIMIT 1`)
		.get() as { status: string; error: string | null; result: string | null; finished_at: string | null } | undefined;
	if (!row) return null;
	const p = row.result ? (JSON.parse(row.result) as MealieProgress) : { total: 0, imported: 0, failed: 0, lastError: null };
	return { ...p, lastError: row.error ?? p.lastError, status: row.status, finished_at: row.finished_at };
}

async function runMealie(job: JobRow) {
	const payload = JSON.parse(job.payload) as MealiePayload;
	const failed = new Set(payload.failed ?? []);
	const all = await listMealieRecipes();
	const open = all.filter((r) => !failed.has(r.id) && !isImported(r.id));
	let lastError: string | null = null;
	for (const r of open.slice(0, MEALIE_BATCH)) {
		try {
			enqueueTranslation(await importMealieRecipe(r.slug, payload.createdBy));
		} catch (err) {
			lastError = `${r.slug}: ${err instanceof Error ? err.message : String(err)}`;
			console.warn(`Mealie ${lastError}`);
			failed.add(r.id);
		}
	}
	const progress: MealieProgress = {
		total: all.length,
		imported: all.filter((r) => isImported(r.id)).length,
		failed: failed.size,
		lastError
	};
	db().prepare('UPDATE jobs SET result = ? WHERE id = ?').run(JSON.stringify(progress), job.id);
	console.log(`Mealie: ${progress.imported} von ${progress.total} übernommen, ${progress.failed} fehlgeschlagen`);
	if (open.length > MEALIE_BATCH) {
		db()
			.prepare(`INSERT INTO jobs (type, payload) VALUES ('mealie', ?)`)
			.run(JSON.stringify({ createdBy: payload.createdBy, failed: [...failed] } satisfies MealiePayload));
	}
}

async function runClassify() {
	const tried = new Set<number>();
	for (;;) {
		const batch = recipesToClassify(200).filter((r) => !tried.has(r.id)).slice(0, 25);
		if (!batch.length) return;
		batch.forEach((r) => tried.add(r.id));
		const { results } = await batchExtractor().classify(batch);
		const ids = new Set(batch.map((b) => b.id));
		for (const r of results) if (ids.has(r.id)) applyClassification(r.id, r.course, r.tags);
		console.log(`Einordnung: ${results.length} von ${batch.length} Rezepten`);
	}
}

async function runTimes() {
	const open = recipesToEstimate();
	for (let i = 0; i < open.length; i += 20) {
		const batch = open.slice(i, i + 20);
		const { results } = await batchExtractor().estimateTimes(batch);
		const ids = new Set(batch.map((b) => b.id));
		for (const r of results) if (ids.has(r.id)) applyEstimate(r.id, r.est_min);
		console.log(`Zeiten: ${results.length} von ${batch.length} Rezepten`);
	}
}

// ---------------------------------------------------------------------------
// Übersetzungen in die eingestellten Sprachen

/** Nach dem Speichern eines Rezepts: fehlende bzw. veraltete Übersetzungen im Hintergrund anlegen. */
export function enqueueTranslation(recipeId: number) {
	if (!missingLanguages(recipeId).length) return;
	const open = db()
		.prepare(`SELECT 1 FROM jobs WHERE type = 'translate' AND status = 'queued' AND (recipe_id = ? OR json_extract(payload, '$.all') = 1)`)
		.get(recipeId);
	if (!open) db().prepare(`INSERT INTO jobs (type, recipe_id, payload) VALUES ('translate', ?, '{}')`).run(recipeId);
	kick();
}

// Der Job für alle ist im payload markiert – nicht über recipe_id IS NULL: Wird ein Rezept gelöscht,
// setzt die Datenbank recipe_id seines wartenden Jobs auf NULL, und der darf nicht alles übersetzen.
const ALL = `type = 'translate' AND json_extract(payload, '$.all') = 1`;

/** Alle Rezepte nachträglich übersetzen (Knopf in der Verwaltung) – ein Job für alle. */
export function enqueueTranslateAll() {
	const open = db().prepare(`SELECT 1 FROM jobs WHERE ${ALL} AND status IN ('queued', 'running')`).get();
	if (!open) db().prepare(`INSERT INTO jobs (type, payload) VALUES ('translate', '{"all":true}')`).run();
	kick();
}

export function translateAllRunning() {
	return !!db().prepare(`SELECT 1 FROM jobs WHERE ${ALL} AND status IN ('queued', 'running')`).get();
}

/** Letzter Lauf für alle: Fehler beim Abbruch oder einzelne Rezepte, die nicht übersetzt werden konnten. */
export function lastTranslateAllError() {
	const row = db()
		.prepare(`SELECT status, error, result FROM jobs WHERE ${ALL} ORDER BY id DESC LIMIT 1`)
		.get() as { status: string; error: string | null; result: string | null } | undefined;
	if (!row) return null;
	if (row.status === 'error') return row.error;
	const r = row.result ? (JSON.parse(row.result) as { failed?: number; lastError?: string | null }) : null;
	return r?.failed ? `${r.failed} ${r.failed === 1 ? 'Rezept' : 'Rezepte'} nicht übersetzt – zuletzt: ${r.lastError}` : null;
}

/**
 * Ein Rezept in alle fehlenden Sprachen übersetzen. Jede Sprache wird gleich gespeichert – bricht es
 * mittendrin ab (z. B. KI überlastet), macht der nächste Lauf dort weiter.
 */
async function translateRecipe(id: number, ai = extractor) {
	// Höchstens einmal neu anfangen: nach einer korrigierten Sprache des Originals
	for (let round = 0; round < 2; round++) {
		const src = translationSource(id);
		if (!src) return;
		let restart = false;
		for (const lang of missingLanguages(id)) {
			const out = await ai().translate(src.content, src.lang, lang);
			const detected = normalizeLang(out.result.source_lang);
			if (detected && detected !== src.lang) {
				console.log(`Rezept ${id}: Original ist ${detected}, nicht ${src.lang} – korrigiert`);
				correctOriginalLang(id, detected);
				restart = true;
				// In die Sprache des Originals braucht es keine Übersetzung; sonst ist das Ergebnis brauchbar
				if (detected !== lang) saveTranslation(id, lang, src.hash, out.result, out.model);
				break;
			}
			saveTranslation(id, lang, src.hash, out.result, out.model);
		}
		if (!restart) return;
	}
}

/** KI gerade nicht nutzbar (Kontingent, Überlastung, Schlüssel, Adresse, Modell) – dann bringt das nächste Rezept auch nichts. */
function fatal(err: unknown): boolean {
	// Bei mehreren KIs zählt der Fehler der letzten: Der Text nennt auch die davor, und das träfe hier immer zu
	if (err instanceof ChainError) return err.cause instanceof UnavailableError || fatal(err.cause);
	return /kontingent|ratenlimit|überlastet|503|429|api-key|api-schlüssel|schlüssel ungültig|nicht erreichbar|modell oder adresse nicht gefunden|keine ki eingerichtet|bitte (ein|adresse und) modell/i.test(
		errorText(err)
	);
}

async function runTranslate(job: JobRow) {
	const payload = JSON.parse(job.payload) as { all?: boolean };
	if (!payload.all) {
		// Rezept inzwischen gelöscht: nichts zu tun
		if (job.recipe_id) await translateRecipe(job.recipe_id);
		return;
	}
	const ids = recipesToTranslate();
	let done = 0;
	let failed = 0;
	let lastError: string | null = null;
	for (const id of ids) {
		try {
			await translateRecipe(id, batchExtractor);
			done++;
		} catch (err) {
			lastError = `Rezept ${id}: ${errorText(err)}`;
			console.warn(`Übersetzung ${lastError}`);
			if (fatal(err)) throw err;
			// Ein einzelnes Rezept, das sich nicht übersetzen lässt, hält die anderen nicht auf
			failed++;
		}
		db().prepare('UPDATE jobs SET result = ? WHERE id = ?').run(JSON.stringify({ done, failed, total: ids.length, lastError }), job.id);
	}
	console.log(`Übersetzung: ${done} von ${ids.length} Rezepten, ${failed} fehlgeschlagen`);
}

let running = false;

async function tick() {
	if (running) return;
	running = true;
	try {
		for (;;) {
			const job = db()
				.prepare(
					`UPDATE jobs SET status = 'running', attempts = attempts + 1
					 WHERE id = (SELECT id FROM jobs WHERE status = 'queued' ORDER BY id LIMIT 1) RETURNING *`
				)
				.get() as JobRow | undefined;
			if (!job) break;
			try {
				const started = Date.now();
				console.log(`Job ${job.id} (${job.type}) gestartet, Rezept ${job.recipe_id}`);
				if (job.type === 'extract') await runExtract(job);
				else if (job.type === 'import') await runImport(job);
				else if (job.type === 'classify') await runClassify();
				else if (job.type === 'times') await runTimes();
				else if (job.type === 'mealie') await runMealie(job);
				else if (job.type === 'translate') await runTranslate(job);
				console.log(`Job ${job.id} fertig nach ${((Date.now() - started) / 1000).toFixed(1)} s`);
				db().prepare(`UPDATE jobs SET status = 'done', finished_at = datetime('now') WHERE id = ?`).run(job.id);
			} catch (err) {
				const msg = errorText(err);
				console.error(`Job ${job.id} fehlgeschlagen:`, err);
				db()
					.prepare(`UPDATE jobs SET status = 'error', error = ?, finished_at = datetime('now') WHERE id = ?`)
					.run(msg, job.id);
				// Eine fehlgeschlagene Übersetzung lässt das Rezept, wie es ist (es bleibt im Original lesbar)
				if (job.recipe_id && (job.type === 'extract' || job.type === 'import')) {
					setRecipeStatus(job.recipe_id, 'error', `${job.type === 'import' ? 'Übernahme' : 'Erkennung'} fehlgeschlagen: ${msg}`);
				}
			}
		}
	} finally {
		running = false;
	}
}

function kick() {
	setImmediate(() => void tick());
}

/** Läuft gerade etwas oder wartet etwas? (Backup einspielen geht nur im Leerlauf) */
export function jobsBusy() {
	return running || !!db().prepare(`SELECT 1 FROM jobs WHERE status IN ('queued', 'running')`).get();
}

let started = false;
export function startWorker() {
	if (started) return;
	started = true;
	// Nach einem Neustart hängengebliebene Jobs wieder einreihen – aber nicht endlos: Ein Job, der
	// den Prozess selbst zum Absturz bringt (z. B. Speicherlimit), würde sonst bei jedem Start erneut laufen.
	const stuck = db()
		.prepare(
			`UPDATE jobs SET status = 'error', error = 'Mehrfach abgebrochen (Neustart während der Verarbeitung).', finished_at = datetime('now')
			 WHERE status = 'running' AND attempts >= ? RETURNING id, recipe_id, type`
		)
		.all(MAX_ATTEMPTS) as { id: number; recipe_id: number | null; type: JobRow['type'] }[];
	for (const j of stuck) {
		console.warn(`Job ${j.id} (${j.type}) nach ${MAX_ATTEMPTS} Versuchen aufgegeben`);
		if (j.recipe_id && (j.type === 'extract' || j.type === 'import')) setRecipeStatus(j.recipe_id, 'error', `${j.type === 'import' ? 'Übernahme' : 'Erkennung'} mehrfach abgebrochen. Mit „Erneut versuchen“ noch einmal starten.`);
	}
	db().prepare(`UPDATE jobs SET status = 'queued' WHERE status = 'running'`).run();
	kick();
	setInterval(() => {
		tidyCookTimers();
		void tick();
	}, 10_000).unref();
}
