import { randomInt } from 'node:crypto';
import { COURSES, type Course } from '#lib/course.ts';
import { canonicalTags, TAG_GROUPS, tagGroup, TAG_VERSION } from '#lib/tags.ts';
import { isLang } from '#lib/languages.ts';
import { DEFAULT_UI_LANG, translate, type UiLang } from '#lib/i18n/index.ts';
import { db } from './db.ts';
import { webUrl, type ExtractedRecipe, type Ingredient, type Step, type TranslateResult } from '#lib/recipe.ts';
import { config } from './config.ts';
import { contentHash } from './content-hash.ts';
import type { TranslateInput } from './extractor/types.ts';
import { personId } from './persons.ts';
import type { PhotoRow } from './photos.ts';
import { isUsable, USABLE, type RecipeStatus } from '#lib/status.ts';

export interface RecipeListItem {
	id: number;
	status: RecipeStatus;
	title: string;
	origin: string | null;
	created_by: string | null;
	updated_at: string;
	thumb_photo_id: number | null;
	tags: string | null;
	course: Course | null;
}

export interface Recipe {
	id: number;
	status: RecipeStatus;
	error: string | null;
	original_lang: string;
	servings_qty: number | null;
	servings_unit: string | null;
	prep_min: number | null;
	cook_min: number | null;
	rest_min: number | null;
	/** geschätzte Gesamtzeit ohne Ruhezeit, siehe total-time.ts */
	est_min: number | null;
	source_text: string | null;
	origin: string | null;
	source_url: string | null;
	dish_photo_id: number | null;
	course: Course | null;
	created_by: string | null;
	created_by_id: number | null;
	updated_by: string | null;
	created_at: string;
	updated_at: string;
	title: string;
	description: string | null;
	ingredients: Ingredient[];
	steps: Step[];
	notes: string | null;
	tags: string[];
	photos: PhotoRow[];
	/** Sprache der gezeigten Texte – das Original, wenn es (noch) keine passende Übersetzung gibt */
	lang: string;
	/** gezeigt wird eine Übersetzung: von welchem Modell */
	translated_by: string | null;
	/** Sprachen, in denen das Rezept gerade aktuell vorliegt (Original zuerst) */
	languages: string[];
}

export interface RecipeInput {
	title: string;
	description: string | null;
	servings_qty: number | null;
	servings_unit: string | null;
	prep_min: number | null;
	cook_min: number | null;
	rest_min: number | null;
	est_min?: number | null;
	source_text: string | null;
	source_url: string | null;
	origin: string | null;
	course: Course | null;
	ingredients: Ingredient[];
	steps: Step[];
	notes: string | null;
	tags: string[];
}

/**
 * Welche Fassung gelesen wird: die gewünschte Sprache, wenn sie das Original ist oder eine Übersetzung
 * zum aktuellen Stand des Originals – sonst das Original. Ohne Sprache immer das Original.
 * lang wird gegen die feste Liste geprüft und darf deshalb direkt in die Abfrage.
 */
export function contentOn(lang?: string | null) {
	if (!lang || !isLang(lang)) return 'c.recipe_id = r.id AND c.is_original = 1';
	return `c.recipe_id = r.id AND c.lang = COALESCE(
		(SELECT t.lang FROM recipe_content t JOIN recipe_content o ON o.recipe_id = t.recipe_id AND o.is_original = 1
		 WHERE t.recipe_id = r.id AND t.lang = '${lang}' AND (t.is_original = 1 OR t.source_hash = o.source_hash)),
		(SELECT o.lang FROM recipe_content o WHERE o.recipe_id = r.id AND o.is_original = 1))`;
}

const listSelect = (lang?: string | null) => `
	SELECT r.id, r.status, c.title, r.source_url IS NOT NULL AS from_web, r.origin, r.created_by, r.updated_at, r.course,
		COALESCE(r.dish_photo_id,
			(SELECT rp.photo_id FROM recipe_photos rp JOIN photos p ON p.id = rp.photo_id
				WHERE rp.recipe_id = r.id AND p.mime <> 'application/pdf' ORDER BY rp.position LIMIT 1)) AS thumb_photo_id,
		(SELECT group_concat(t.key, ', ') FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id WHERE rt.recipe_id = r.id) AS tags
	FROM recipes r
	LEFT JOIN recipe_content c ON ${contentOn(lang)}`;

/** Gesamtzeit ohne Ruhezeit, 0 = unbekannt – dieselbe Regel wie totalTime() in total-time.ts */
const KNOWN_MIN = 'COALESCE(r.prep_min, 0) + COALESCE(r.cook_min, 0)';
const NO_TOTAL = '(r.prep_min IS NULL OR r.cook_min IS NULL)';
const TOTAL_MIN = `CASE WHEN ${NO_TOTAL} THEN MAX(COALESCE(r.est_min, 0), ${KNOWN_MIN}) ELSE ${KNOWN_MIN} END`;

/** „schnell“: höchstens 30 Minuten */
const QUICK = `${TOTAL_MIN} BETWEEN 1 AND 30`;

/** FTS5-Abfrage aus Freitext: jedes Wort als Präfix-Suche. */
function ftsQuery(q: string) {
	return q
		.split(/\s+/)
		.map((w) => w.replace(/["*^():\0]/g, ''))
		.filter(Boolean)
		.map((w) => `"${w}"*`)
		.join(' ');
}

export interface RecipeFilter {
	q?: string;
	/** Kategorien: innerhalb einer Gruppe reicht eine (oder), über Gruppen hinweg müssen alle passen (und) */
	tags?: string[];
	/** Gang – eine der angegebenen */
	courses?: Course[];
	/** höchstens 30 Minuten, ohne Ruhezeit */
	quick?: boolean;
	/** höchstens so viele Minuten, ohne Ruhezeit */
	maxMinutes?: number;
	origin?: string;
	creator?: string;
	/** „offen“: alles, was noch nicht geprüft ist */
	status?: RecipeStatus | 'offen';
	sort?: 'az' | 'neu';
	/** Titel in dieser Sprache, wenn übersetzt */
	lang?: string | null;
	/** Sprache der Oberfläche für die Platzhalter-Titel („Wird erkannt …“) */
	uiLang?: UiLang;
}

const byTitle = new Intl.Collator('de');

export function listRecipes(opts: RecipeFilter = {}): RecipeListItem[] {
	const where: string[] = [];
	const params: unknown[] = [];
	const fts = opts.q ? ftsQuery(opts.q) : '';
	if (fts) {
		where.push('r.id IN (SELECT recipe_id FROM recipe_fts WHERE recipe_fts MATCH ?)');
		params.push(fts);
	}
	const byGroup = new Map<string, string[]>();
	for (const tag of opts.tags ?? []) {
		const g = tagGroup(tag) ?? 'weitere';
		byGroup.set(g, [...(byGroup.get(g) ?? []), tag]);
	}
	for (const tags of byGroup.values()) {
		where.push(
			`r.id IN (SELECT rt.recipe_id FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id
			 WHERE t.key IN (SELECT value FROM json_each(?)))`
		);
		params.push(JSON.stringify(tags));
	}
	if (opts.courses?.length) {
		where.push('r.course IN (SELECT value FROM json_each(?))');
		params.push(JSON.stringify(opts.courses));
	}
	if (opts.quick) where.push(QUICK);
	if (opts.maxMinutes) {
		where.push(`${TOTAL_MIN} BETWEEN 1 AND ?`);
		params.push(opts.maxMinutes);
	}
	if (opts.origin) {
		where.push('r.origin = ? COLLATE NOCASE');
		params.push(opts.origin);
	}
	if (opts.creator) {
		where.push('r.created_by_id = (SELECT id FROM persons WHERE name = ?)');
		params.push(opts.creator);
	}
	if (opts.status === 'offen') {
		where.push(`r.status <> 'ready'`);
	} else if (opts.status) {
		where.push('r.status = ?');
		params.push(opts.status);
	}
	const order =
		opts.sort === 'neu'
			? 'r.created_at DESC, r.id DESC'
			: `CASE r.status WHEN 'ready' THEN 1 ELSE 0 END, r.id`;
	const sql = `${listSelect(opts.lang)} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order}`;
	const rows = db().prepare(sql).all(...params) as (Omit<RecipeListItem, 'title'> & { title: string | null; from_web: 0 | 1 })[];
	// Noch ohne Titel (wird erkannt / fehlgeschlagen): Platzhalter in der Sprache der Oberfläche
	const ui = opts.uiLang ?? DEFAULT_UI_LANG;
	const list = rows.map(({ from_web, ...r }) => ({
		...r,
		title:
			r.title ??
			translate(ui, r.status !== 'error' ? 'list.recognizing' : from_web ? 'list.importFailed' : 'list.recognitionFailed')
	}));
	if (opts.sort === 'neu') return list;
	// Hier statt in SQLite sortieren: Dort stünden Ä, Ö und Ü hinter Z
	return list.sort((a, b) => Number(a.status === 'ready') - Number(b.status === 'ready') || byTitle.compare(a.title, b.title));
}

export interface TagOption {
	key: string;
	n: number;
}

/** Auswahllisten für die Filter: Gang, Kategorien nach Gruppen (mit Anzahl), Herkünfte, Erfasser. */
export function filterOptions() {
	const all = db()
		.prepare(
			`SELECT t.key, COUNT(*) AS n FROM tags t JOIN recipe_tags rt ON rt.tag_id = t.id
			 JOIN recipes r ON r.id = rt.recipe_id AND r.status ${USABLE}
			 GROUP BY t.id ORDER BY n DESC, t.key COLLATE NOCASE`
		)
		.all() as TagOption[];
	const groups = [...TAG_GROUPS.map((g) => ({ key: g.key, label: g.label })), { key: 'weitere', label: 'Weitere Schlagwörter' }]
		.map((g) => ({ ...g, tags: all.filter((t) => (tagGroup(t.key) ?? 'weitere') === g.key) }))
		.filter((g) => g.tags.length);
	const courses = db()
		.prepare(
			`SELECT course AS key, COUNT(*) AS n FROM recipes WHERE course IS NOT NULL AND status ${USABLE}
			 GROUP BY course`
		)
		.all() as { key: Course; n: number }[];
	courses.sort((a, b) => COURSES.indexOf(a.key) - COURSES.indexOf(b.key));
	const quick = (
		db().prepare(`SELECT COUNT(*) AS n FROM recipes r WHERE status ${USABLE} AND ${QUICK}`).get() as { n: number }
	).n;
	const creators = (
		db()
			.prepare(
				`SELECT p.name FROM persons p WHERE EXISTS (SELECT 1 FROM recipes r WHERE r.created_by_id = p.id)
				 ORDER BY p.name COLLATE NOCASE`
			)
			.all() as { name: string }[]
	).map((p) => p.name);
	return { groups, courses, quick, origins: listOrigins(), creators };
}

/**
 * Sprache aus ?sprache=…: eine der unterstützten – oder die des Originals, auch wenn die App sie nicht
 * anbietet (z. B. Polnisch); dann null = Original. Alles andere: fallback, die Sprache der Person.
 */
export function viewLang(id: number, asked: string | null, fallback: string | null | undefined): string | null {
	if (isLang(asked)) return asked;
	if (asked && db().prepare('SELECT 1 FROM recipe_content WHERE recipe_id = ? AND is_original = 1 AND lang = ?').get(id, asked)) return null;
	return fallback ?? null;
}

/** Rezept lesen – mit lang in dieser Sprache, wenn eine aktuelle Übersetzung da ist, sonst im Original. */
export function getRecipe(id: number, lang?: string | null): Recipe | null {
	const r = db()
		.prepare(
			`SELECT r.*, c.title, c.description, c.ingredients, c.steps, c.notes, c.lang AS lang,
				CASE WHEN c.is_original = 1 THEN NULL ELSE COALESCE(c.translated_by, 'KI') END AS translated_by
			 FROM recipes r LEFT JOIN recipe_content c ON ${contentOn(lang)}
			 WHERE r.id = ?`
		)
		.get(id) as
		| (Omit<Recipe, 'ingredients' | 'steps' | 'tags' | 'photos' | 'languages'> & { ingredients: string | null; steps: string | null })
		| undefined;
	if (!r) return null;
	const languages = (
		db()
			.prepare(
				`SELECT t.lang FROM recipe_content t JOIN recipe_content o ON o.recipe_id = t.recipe_id AND o.is_original = 1
				 WHERE t.recipe_id = ? AND (t.is_original = 1 OR t.source_hash = o.source_hash)
				 ORDER BY t.is_original DESC, t.lang`
			)
			.all(id) as { lang: string }[]
	).map((x) => x.lang);
	const photos = db()
		.prepare(
			`SELECT p.* FROM photos p JOIN recipe_photos rp ON rp.photo_id = p.id
			 WHERE rp.recipe_id = ? ORDER BY rp.position`
		)
		.all(id) as PhotoRow[];
	const tags = (
		db()
			.prepare('SELECT t.key FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id WHERE rt.recipe_id = ? ORDER BY t.key')
			.all(id) as { key: string }[]
	).map((t) => t.key);
	return {
		...r,
		title: r.title ?? '',
		// auch schon gespeicherte Links prüfen (ältere Mealie-Importe, Backups)
		source_url: webUrl(r.source_url),
		lang: r.lang ?? r.original_lang,
		ingredients: r.ingredients ? JSON.parse(r.ingredients) : [],
		steps: r.steps ? JSON.parse(r.steps) : [],
		tags,
		photos,
		languages
	};
}

export function createPendingRecipe(photoIds: number[], createdBy: string, origin: string | null = null): number {
	return db().transaction(() => {
		const pid = personId(createdBy);
		const { id } = db()
			.prepare(
				`INSERT INTO recipes (status, created_by, updated_by, created_by_id, updated_by_id, origin)
				 VALUES ('processing', ?, ?, ?, ?, ?) RETURNING id`
			)
			.get(createdBy, createdBy, pid, pid, origin) as { id: number };
		attachPhotos(id, photoIds);
		return id;
	})();
}

/** Platzhalter für ein Rezept, das von einer Webseite übernommen wird. */
export function createImportRecipe(url: string | null, createdBy: string): number {
	const id = createPendingRecipe([], createdBy);
	db().prepare('UPDATE recipes SET source_url = ? WHERE id = ?').run(url, id);
	return id;
}

export function attachPhotos(recipeId: number, photoIds: number[]) {
	const start = (
		db().prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM recipe_photos WHERE recipe_id = ?').get(recipeId) as {
			p: number;
		}
	).p;
	const stmt = db().prepare('INSERT OR IGNORE INTO recipe_photos (recipe_id, photo_id, position) VALUES (?, ?, ?)');
	photoIds.forEach((pid, i) => stmt.run(recipeId, pid, start + i));
}

export function setRecipeStatus(id: number, status: RecipeStatus, error: string | null = null) {
	db().prepare(`UPDATE recipes SET status = ?, error = ?, updated_at = datetime('now') WHERE id = ?`).run(status, error, id);
}

function setTags(recipeId: number, tags: string[]) {
	db().prepare('DELETE FROM recipe_tags WHERE recipe_id = ?').run(recipeId);
	// Schreibweise der festen Liste gewinnt (z. B. „Rind“ statt „rind“)
	const ins = db().prepare('INSERT INTO tags (key) VALUES (?) ON CONFLICT(key) DO UPDATE SET key = excluded.key RETURNING id');
	const link = db().prepare('INSERT OR IGNORE INTO recipe_tags (recipe_id, tag_id) VALUES (?, ?)');
	for (const key of canonicalTags(tags)) {
		const { id } = ins.get(key) as { id: number };
		link.run(recipeId, id);
	}
	db().prepare('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM recipe_tags)').run();
}

function indexFts(recipeId: number, input: RecipeInput) {
	db().prepare('DELETE FROM recipe_fts WHERE recipe_id = ?').run(recipeId);
	const body = [
		input.description,
		input.ingredients.map((i) => `${i.item} ${i.note ?? ''}`).join(' '),
		input.steps.map((s) => s.text).join(' '),
		input.notes,
		input.tags.join(' '),
		input.source_text,
		input.origin,
		// Übersetzungen mit durchsuchen – wer englisch sucht, findet auch so
		...(
			db()
				.prepare('SELECT title, ingredients, steps FROM recipe_content WHERE recipe_id = ? AND is_original = 0')
				.all(recipeId) as { title: string; ingredients: string; steps: string }[]
		).map((t) =>
			[t.title, (JSON.parse(t.ingredients) as Ingredient[]).map((i) => i.item).join(' '), (JSON.parse(t.steps) as Step[]).map((s) => s.text).join(' ')].join(' ')
		)
	]
		.filter(Boolean)
		.join('\n');
	db().prepare('INSERT INTO recipe_fts (title, body, recipe_id) VALUES (?, ?, ?)').run(input.title, body, recipeId);
}

/** Schätzungen kommen auch von der KI: nur glaubhafte Werte, höchstens zwei Tage */
const saneMinutes = (m: number | null | undefined) => (m && m >= 1 && m <= 2880 ? Math.round(m) : null);

export function saveRecipe(
	id: number,
	input: RecipeInput,
	opts: { status: RecipeStatus; by: string; lang?: string; /** Kategorien kamen von der KI nach der festen Liste */ tagsVersion?: number; /** Frisch importiert: Fassung unverändert aufbewahren, mit Ausgangstext, falls es einen gibt */ imported?: { text: string | null } }
) {
	db().transaction(() => {
		db()
			.prepare(
				`UPDATE recipes SET status = ?, error = NULL, servings_qty = ?, servings_unit = ?, prep_min = ?, cook_min = ?,
				 rest_min = ?, est_min = ?, source_text = ?, source_url = ?, origin = ?, course = ?, updated_by = ?, updated_by_id = ?,
				 original_lang = COALESCE(?, original_lang),
				 updated_at = datetime('now') WHERE id = ?`
			)
			.run(
				opts.status,
				input.servings_qty,
				input.servings_unit,
				input.prep_min,
				input.cook_min,
				input.rest_min,
				saneMinutes(input.est_min),
				input.source_text,
				input.source_url,
				input.origin,
				input.course,
				opts.by,
				personId(opts.by),
				opts.lang ?? null,
				id
			);
		const lang = (db().prepare('SELECT original_lang FROM recipes WHERE id = ?').get(id) as { original_lang: string })
			.original_lang;
		const content = {
			title: input.title,
			description: input.description,
			ingredients: JSON.stringify(input.ingredients),
			steps: JSON.stringify(input.steps),
			notes: input.notes
		};
		// Hat sich die Sprache des Originals geändert, ist die alte Fassung ab jetzt nur noch eine
		// veraltete Übersetzung (wird neu übersetzt) – es gibt immer genau ein Original.
		db()
			.prepare('UPDATE recipe_content SET is_original = 0, translated_by = NULL, source_hash = NULL WHERE recipe_id = ? AND lang <> ? AND is_original = 1')
			.run(id, lang);
		db()
			.prepare(
				`INSERT INTO recipe_content (recipe_id, lang, is_original, title, description, ingredients, steps, notes, translated_by, source_hash, updated_at)
				 VALUES (?, ?, 1, ?, ?, ?, ?, ?, NULL, ?, datetime('now'))
				 ON CONFLICT(recipe_id, lang) DO UPDATE SET is_original = 1, title = excluded.title, description = excluded.description,
				 ingredients = excluded.ingredients, steps = excluded.steps, notes = excluded.notes, translated_by = NULL,
				 source_hash = excluded.source_hash, updated_at = excluded.updated_at`
			)
			.run(id, lang, content.title, content.description, content.ingredients, content.steps, content.notes, contentHash(content));
		if (opts.imported) saveImportVersion(id, lang, input, opts.imported.text);
		setTags(id, input.tags);
		if (opts.tagsVersion) db().prepare('UPDATE recipes SET tags_version = ? WHERE id = ?').run(opts.tagsVersion, id);
		indexFts(id, { ...input, tags: canonicalTags(input.tags) });
	})();
}

// ---- Fassung vom Import ----------------------------------------------------------------------------

/** Das Rezept, wie es importiert wurde – bleibt, auch wenn das Original danach bearbeitet wird */
export interface ImportVersion extends Pick<RecipeInput, 'title' | 'description' | 'servings_qty' | 'servings_unit' | 'ingredients' | 'steps' | 'notes'> {
	lang: string;
	text: string | null;
	imported_at: string;
}

/** Ein erneuter Import (z. B. „Erneut versuchen“) ersetzt die alte Fassung. */
function saveImportVersion(id: number, lang: string, i: RecipeInput, text: string | null) {
	const content = {
		title: i.title,
		description: i.description,
		servings_qty: i.servings_qty,
		servings_unit: i.servings_unit,
		ingredients: i.ingredients,
		steps: i.steps,
		notes: i.notes
	};
	db().prepare('INSERT OR REPLACE INTO recipe_imports (recipe_id, lang, content, text) VALUES (?, ?, ?, ?)').run(id, lang, JSON.stringify(content), text);
}

export const hasImportVersion = (id: number) => !!db().prepare('SELECT 1 FROM recipe_imports WHERE recipe_id = ?').get(id);

export function getImportVersion(id: number): ImportVersion | null {
	const r = db().prepare('SELECT lang, content, text, imported_at FROM recipe_imports WHERE recipe_id = ?').get(id) as
		| { lang: string; content: string; text: string | null; imported_at: string }
		| undefined;
	return r ? { ...JSON.parse(r.content), lang: r.lang, text: r.text, imported_at: r.imported_at } : null;
}

export function extractedToInput(r: ExtractedRecipe, sourceText: string | null): RecipeInput {
	return {
		title: r.title,
		description: r.description,
		servings_qty: r.servings_qty,
		servings_unit: r.servings_unit,
		prep_min: r.prep_min,
		cook_min: r.cook_min,
		rest_min: r.rest_min,
		est_min: r.est_min,
		source_text: sourceText,
		source_url: null,
		origin: r.origin,
		course: r.course,
		ingredients: r.ingredients,
		steps: r.steps,
		notes: r.notes,
		tags: r.tags
	};
}

export function deleteRecipe(id: number) {
	db().transaction(() => {
		db().prepare('DELETE FROM recipe_fts WHERE recipe_id = ?').run(id);
		db().prepare('DELETE FROM recipes WHERE id = ?').run(id);
		db().prepare('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM recipe_tags)').run();
	})();
	// Fotos bleiben bewusst erhalten (Originale gehen nie verloren).
}

/** Alle bisher eingetragenen Herkünfte („Rezept von“), für Vorschläge und Filter. */
export function listOrigins(): string[] {
	return (
		db()
			.prepare(`SELECT origin FROM recipes WHERE origin IS NOT NULL GROUP BY origin COLLATE NOCASE ORDER BY origin COLLATE NOCASE`)
			.all() as { origin: string }[]
	).map((r) => r.origin);
}

/** Foto vom fertigen Gericht setzen oder entfernen (das Foto selbst bleibt gespeichert). */
export function setDishPhoto(id: number, photoId: number | null, by: string) {
	db()
		.prepare(`UPDATE recipes SET dish_photo_id = ?, updated_by = ?, updated_by_id = ?, updated_at = datetime('now') WHERE id = ?`)
		.run(photoId, by, personId(by), id);
}

/** Titel und Zutaten aller fertigen bzw. erkannten Rezepte, für die Restekiste. */
export function recipesWithIngredients(): {
	id: number;
	title: string;
	course: Course | null;
	thumb_photo_id: number | null;
	ingredients: Ingredient[];
}[] {
	const rows = db()
		.prepare(
			`SELECT r.id, c.title, c.ingredients, r.course,
				COALESCE(r.dish_photo_id,
					(SELECT rp.photo_id FROM recipe_photos rp JOIN photos p ON p.id = rp.photo_id
				WHERE rp.recipe_id = r.id AND p.mime <> 'application/pdf' ORDER BY rp.position LIMIT 1)) AS thumb_photo_id
			 FROM recipes r JOIN recipe_content c ON c.recipe_id = r.id AND c.is_original = 1
			 WHERE r.status ${USABLE}`
		)
		.all() as { id: number; title: string; ingredients: string; course: Course | null; thumb_photo_id: number | null }[];
	return rows.map((r) => ({ ...r, ingredients: JSON.parse(r.ingredients) as Ingredient[] }));
}

/** Rezepte, die noch nicht nach der festen Kategorienliste eingeordnet sind (oder keinen Gang haben). */
export function recipesToClassify(limit = 1000) {
	const rows = db()
		.prepare(
			`SELECT r.id, c.title, c.description, c.ingredients, c.steps,
				(SELECT group_concat(t.key, '|') FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id WHERE rt.recipe_id = r.id) AS tags
			 FROM recipes r JOIN recipe_content c ON c.recipe_id = r.id AND c.is_original = 1
			 WHERE (r.course IS NULL OR r.tags_version < ?) AND r.status ${USABLE} ORDER BY r.id LIMIT ?`
		)
		.all(TAG_VERSION, limit) as { id: number; title: string; description: string | null; ingredients: string; steps: string; tags: string | null }[];
	return rows.map((r) => ({
		id: r.id,
		title: r.title,
		description: r.description,
		ingredients: (JSON.parse(r.ingredients) as Ingredient[]).map((i) => i.item),
		steps: (JSON.parse(r.steps) as { text: string }[]).map((s) => s.text).join(' ').slice(0, 400),
		tags: r.tags ? r.tags.split('|') : []
	}));
}

export function countToClassify() {
	return (
		db()
			.prepare(`SELECT COUNT(*) AS n FROM recipes WHERE (course IS NULL OR tags_version < ?) AND status ${USABLE}`)
			.get(TAG_VERSION) as { n: number }
	).n;
}

/**
 * Ergebnis der Einordnung speichern: feste Kategorien von der KI, freie Schlagwörter bleiben.
 * Ein schon gesetzter Gang wird nicht überschrieben (kann von Hand korrigiert sein).
 */
export function applyClassification(id: number, course: Course, tags: string[]) {
	db().transaction(() => {
		db().prepare('UPDATE recipes SET course = COALESCE(course, ?), tags_version = ? WHERE id = ?').run(course, TAG_VERSION, id);
		const free = (
			db()
				.prepare('SELECT t.key FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id WHERE rt.recipe_id = ?')
				.all(id) as { key: string }[]
		)
			.map((t) => t.key)
			.filter((t) => tagGroup(t) === null);
		setTags(id, [...tags.filter((t) => tagGroup(t) !== null), ...free]);
		// Suchindex: Kategorien sind Teil davon
		const r = getRecipe(id);
		if (r) indexFts(id, r);
	})();
}

const TO_ESTIMATE = `FROM recipes r JOIN recipe_content c ON c.recipe_id = r.id AND c.is_original = 1
	WHERE ${NO_TOTAL} AND r.est_min IS NULL AND r.status ${USABLE} AND c.steps <> '[]'`;

/** Rezepte, bei denen Vorbereitung oder Garen fehlt und noch nichts geschätzt ist */
export function recipesToEstimate() {
	const rows = db().prepare(`SELECT r.id, r.prep_min, r.cook_min, c.title, c.ingredients, c.steps ${TO_ESTIMATE} ORDER BY r.id`).all() as {
		id: number; prep_min: number | null; cook_min: number | null; title: string; ingredients: string; steps: string;
	}[];
	return rows.map((r) => ({
		...r,
		ingredients: (JSON.parse(r.ingredients) as Ingredient[]).map((i) => [i.qty, i.unit, i.item, i.note].filter(Boolean).join(' ')),
		steps: (JSON.parse(r.steps) as Step[]).map((s) => s.text).join('\n').slice(0, 3000)
	}));
}

export const countToEstimate = () => (db().prepare(`SELECT COUNT(*) AS n ${TO_ESTIMATE}`).get() as { n: number }).n;

/** Schätzung eintragen; was inzwischen jemand von Hand gesetzt hat, bleibt */
export function applyEstimate(id: number, min: number) {
	db().prepare('UPDATE recipes SET est_min = ? WHERE id = ? AND est_min IS NULL').run(saneMinutes(min), id);
}

export interface DiceCard {
	id: number;
	title: string;
	origin: string | null;
	/** Gesamtzeit ohne Ruhezeit */
	minutes: number | null;
	estimated: 0 | 1;
	thumb_photo_id: number | null;
}

const cardSelect = (lang?: string | null) => `
	SELECT r.id, c.title, r.origin,
		NULLIF(${TOTAL_MIN}, 0) AS minutes, ${NO_TOTAL} AND r.est_min IS NOT NULL AS estimated,
		COALESCE(r.dish_photo_id,
			(SELECT rp.photo_id FROM recipe_photos rp JOIN photos p ON p.id = rp.photo_id
				WHERE rp.recipe_id = r.id AND p.mime <> 'application/pdf' ORDER BY rp.position LIMIT 1)) AS thumb_photo_id
	FROM recipes r JOIN recipe_content c ON ${contentOn(lang)}
	WHERE r.status ${USABLE}`;

/** Alle Hauptgerichte, die zum Filter passen („Was koche ich heute?“). */
export function diceCandidates(opts: { vegetarian?: boolean; quick?: boolean; lang?: string | null }): DiceCard[] {
	const where = [`r.course = 'hauptgericht'`];
	if (opts.vegetarian) {
		where.push(`EXISTS (SELECT 1 FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id
			WHERE rt.recipe_id = r.id AND lower(t.key) IN ('vegetarisch', 'vegan'))`);
	}
	if (opts.quick) where.push(QUICK);
	return db().prepare(`${cardSelect(opts.lang)} AND ${where.join(' AND ')}`).all() as DiceCard[];
}

/** Filter aus der Adresse: ?veg=1 vegetarisch, ?schnell=1 höchstens 30 Min., ?ohne=1,2,3 kürzlich gezogene */
export const drawOptions = (q: URLSearchParams) => ({
	vegetarian: q.get('veg') === '1',
	quick: q.get('schnell') === '1',
	recent: (q.get('ohne') ?? '').split(',').map(Number).filter(Number.isInteger)
});

/** Zufällig ein Hauptgericht ziehen; kürzlich gezogene zählen nur, solange noch etwas übrig bleibt. */
export function drawDish(opts: ReturnType<typeof drawOptions> & { lang?: string | null }): { pool: DiceCard[]; winner: DiceCard | null } {
	const pool = diceCandidates(opts);
	if (!pool.length) return { pool, winner: null };
	const recent = new Set(opts.recent);
	const fresh = pool.filter((r) => !recent.has(r.id));
	const choices = fresh.length ? fresh : pool;
	return { pool, winner: choices[randomInt(choices.length)] };
}

/** Ein paar beliebige Rezepte als Füllung für die Würfel-Animation. */
export function randomCards(limit: number, exclude: number[], lang?: string | null): DiceCard[] {
	return db()
		.prepare(`${cardSelect(lang)} AND r.id NOT IN (SELECT value FROM json_each(?)) ORDER BY random() LIMIT ?`)
		.all(JSON.stringify(exclude), limit) as DiceCard[];
}

export interface Neighbor {
	id: number;
	title: string;
}

/** Vorheriges/nächstes Rezept in der normalen Listen-Reihenfolge – fürs Blättern ohne Listen-Kontext. */
export function neighbors(id: number, lang?: string | null): { prev: Neighbor | null; next: Neighbor | null } {
	const list = listRecipes({ lang }).filter((r) => isUsable(r.status));
	const i = list.findIndex((r) => r.id === id);
	const pick = (r: RecipeListItem | undefined) => (r ? { id: r.id, title: r.title } : null);
	return i < 0 ? { prev: null, next: null } : { prev: pick(list[i - 1]), next: pick(list[i + 1]) };
}

// ---- Übersetzungen ---------------------------------------------------------------------------------

interface OriginalRow {
	lang: string;
	title: string;
	description: string | null;
	ingredients: string;
	steps: string;
	notes: string | null;
	source_hash: string | null;
}

function originalRow(id: number): OriginalRow | undefined {
	return db()
		.prepare('SELECT lang, title, description, ingredients, steps, notes, source_hash FROM recipe_content WHERE recipe_id = ? AND is_original = 1')
		.get(id) as OriginalRow | undefined;
}

/** Sprachen, in die ein Rezept (noch) übersetzt werden muss – fehlt oder ist veraltet. */
export function missingLanguages(id: number, langs: string[] = config.recipeLanguages): string[] {
	const o = originalRow(id);
	if (!o) return [];
	const fresh = new Set(
		(
			db()
				.prepare('SELECT lang FROM recipe_content WHERE recipe_id = ? AND is_original = 0 AND source_hash = ?')
				.all(id, o.source_hash) as { lang: string }[]
		).map((x) => x.lang)
	);
	return langs.filter((l) => l !== o.lang && !fresh.has(l));
}

/** Erkannte bzw. fertige Rezepte, denen mindestens eine eingestellte Sprache fehlt. */
export function recipesToTranslate(langs: string[] = config.recipeLanguages): number[] {
	return (
		db()
			.prepare(
				`SELECT DISTINCT o.recipe_id AS id FROM recipe_content o
				 JOIN recipes r ON r.id = o.recipe_id AND r.status ${USABLE}
				 JOIN json_each(?) l ON l.value <> o.lang
				 WHERE o.is_original = 1 AND NOT EXISTS (
					SELECT 1 FROM recipe_content t WHERE t.recipe_id = o.recipe_id AND t.lang = l.value AND t.source_hash = o.source_hash)
				 ORDER BY o.recipe_id`
			)
			.all(JSON.stringify(langs)) as { id: number }[]
	).map((r) => r.id);
}

/** Texte des Originals für die KI – ohne Mengen, Einheiten und Wortlaut der Vorlage. */
export function translationSource(id: number): { lang: string; hash: string; content: TranslateInput } | null {
	const o = originalRow(id);
	if (!o || !o.source_hash) return null;
	const ingredients = JSON.parse(o.ingredients) as Ingredient[];
	return {
		lang: o.lang,
		hash: o.source_hash,
		content: {
			title: o.title,
			description: o.description,
			ingredients: ingredients.map((i) => ({ group: i.group, item: i.item, note: i.note })),
			steps: (JSON.parse(o.steps) as Step[]).map((s) => s.text),
			notes: o.notes
		}
	};
}

/**
 * Übersetzung speichern. Mengen, Einheiten und „original“ kommen vom Original; passt die Länge der
 * Listen nicht, wird nichts gespeichert. Hat sich das Original inzwischen geändert (hash), auch nicht.
 * Rückgabe: gespeichert?
 */
export function saveTranslation(id: number, lang: string, hash: string, t: TranslateResult, model: string): boolean {
	return db().transaction(() => {
		const o = originalRow(id);
		if (!o || o.source_hash !== hash || o.lang === lang) return false;
		const ingredients = JSON.parse(o.ingredients) as Ingredient[];
		const steps = JSON.parse(o.steps) as Step[];
		if (t.ingredients.length !== ingredients.length || t.steps.length !== steps.length) {
			throw new Error(`Übersetzung unvollständig (${t.ingredients.length}/${ingredients.length} Zutaten, ${t.steps.length}/${steps.length} Schritte).`);
		}
		const merged = ingredients.map((i, n) => ({ ...i, group: t.ingredients[n].group, item: t.ingredients[n].item, note: t.ingredients[n].note }));
		db()
			.prepare(
				`INSERT INTO recipe_content (recipe_id, lang, is_original, title, description, ingredients, steps, notes, translated_by, source_hash, updated_at)
				 VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
				 ON CONFLICT(recipe_id, lang) DO UPDATE SET title = excluded.title, description = excluded.description,
				 ingredients = excluded.ingredients, steps = excluded.steps, notes = excluded.notes,
				 translated_by = excluded.translated_by, source_hash = excluded.source_hash, updated_at = excluded.updated_at
				 WHERE recipe_content.is_original = 0`
			)
			.run(id, lang, t.title, t.description, JSON.stringify(merged), JSON.stringify(t.steps.map((text) => ({ text }))), t.notes, model, hash);
		const r = getRecipe(id);
		if (r) indexFts(id, r);
		return true;
	})();
}

/**
 * Die KI hat festgestellt, dass das Original in Wahrheit in einer anderen Sprache geschrieben ist
 * (z. B. englisches Mealie-Rezept, das als deutsch übernommen wurde): Sprache des Originals korrigieren.
 */
export function correctOriginalLang(id: number, lang: string) {
	if (!isLang(lang)) return;
	// (Aufrufer bildet den Code der KI vorher mit normalizeLang auf die Liste ab)
	db().transaction(() => {
		const o = originalRow(id);
		if (!o || o.lang === lang) return;
		db().prepare('DELETE FROM recipe_content WHERE recipe_id = ? AND lang = ? AND is_original = 0').run(id, lang);
		db().prepare('UPDATE recipe_content SET lang = ? WHERE recipe_id = ? AND is_original = 1').run(lang, id);
		db().prepare('UPDATE recipes SET original_lang = ? WHERE id = ?').run(lang, id);
		db().prepare('UPDATE recipe_imports SET lang = ? WHERE recipe_id = ? AND lang = ?').run(lang, id, o.lang);
	})();
}
