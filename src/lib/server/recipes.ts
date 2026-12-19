import { COURSES, type Course } from '#lib/course.ts';
import { canonicalTags, TAG_GROUPS, tagGroup, TAG_VERSION } from '#lib/tags.ts';
import { db } from './db.ts';
import type { ExtractedRecipe, Ingredient, Step } from '#lib/recipe.ts';
import { personId } from './persons.ts';
import type { PhotoRow } from './photos.ts';

export type RecipeStatus = 'processing' | 'review' | 'ready' | 'error';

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
}

export interface RecipeInput {
	title: string;
	description: string | null;
	servings_qty: number | null;
	servings_unit: string | null;
	prep_min: number | null;
	cook_min: number | null;
	rest_min: number | null;
	source_text: string | null;
	source_url: string | null;
	origin: string | null;
	course: Course | null;
	ingredients: Ingredient[];
	steps: Step[];
	notes: string | null;
	tags: string[];
}

const LIST_SELECT = `
	SELECT r.id, r.status, CASE
		WHEN c.title IS NOT NULL THEN c.title
		WHEN r.status = 'error' AND r.source_url IS NOT NULL THEN 'Übernahme fehlgeschlagen'
		WHEN r.status = 'error' THEN 'Erkennung fehlgeschlagen'
		ELSE 'Wird erkannt …' END AS title, r.origin, r.created_by, r.updated_at, r.course,
		COALESCE(r.dish_photo_id,
			(SELECT rp.photo_id FROM recipe_photos rp JOIN photos p ON p.id = rp.photo_id
				WHERE rp.recipe_id = r.id AND p.mime <> 'application/pdf' ORDER BY rp.position LIMIT 1)) AS thumb_photo_id,
		(SELECT group_concat(t.key, ', ') FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id WHERE rt.recipe_id = r.id) AS tags
	FROM recipes r
	LEFT JOIN recipe_content c ON c.recipe_id = r.id AND c.is_original = 1`;

/** „schnell“: Vorbereitung + Garen bekannt und höchstens 30 Minuten */
const QUICK = 'COALESCE(r.prep_min, 0) + COALESCE(r.cook_min, 0) BETWEEN 1 AND 30';

/** FTS5-Abfrage aus Freitext: jedes Wort als Präfix-Suche. */
function ftsQuery(q: string) {
	return q
		.split(/\s+/)
		.map((w) => w.replace(/["*^():]/g, ''))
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
	/** Vorbereitung + Garen höchstens 30 Minuten */
	quick?: boolean;
	origin?: string;
	creator?: string;
	/** „offen“: alles, was noch nicht geprüft ist */
	status?: RecipeStatus | 'offen';
	sort?: 'az' | 'neu';
}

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
			: `CASE r.status WHEN 'ready' THEN 1 ELSE 0 END, title COLLATE NOCASE`;
	const sql = `${LIST_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order}`;
	return db().prepare(sql).all(...params) as RecipeListItem[];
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
			 JOIN recipes r ON r.id = rt.recipe_id AND r.status IN ('ready', 'review')
			 GROUP BY t.id ORDER BY n DESC, t.key COLLATE NOCASE`
		)
		.all() as TagOption[];
	const groups = [...TAG_GROUPS.map((g) => ({ key: g.key, label: g.label })), { key: 'weitere', label: 'Weitere Schlagwörter' }]
		.map((g) => ({ ...g, tags: all.filter((t) => (tagGroup(t.key) ?? 'weitere') === g.key) }))
		.filter((g) => g.tags.length);
	const courses = db()
		.prepare(
			`SELECT course AS key, COUNT(*) AS n FROM recipes WHERE course IS NOT NULL AND status IN ('ready', 'review')
			 GROUP BY course`
		)
		.all() as { key: Course; n: number }[];
	courses.sort((a, b) => COURSES.indexOf(a.key) - COURSES.indexOf(b.key));
	const quick = (
		db().prepare(`SELECT COUNT(*) AS n FROM recipes r WHERE status IN ('ready', 'review') AND ${QUICK}`).get() as { n: number }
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

export function getRecipe(id: number): Recipe | null {
	const r = db()
		.prepare(
			`SELECT r.*, c.title, c.description, c.ingredients, c.steps, c.notes
			 FROM recipes r LEFT JOIN recipe_content c ON c.recipe_id = r.id AND c.is_original = 1
			 WHERE r.id = ?`
		)
		.get(id) as (Omit<Recipe, 'ingredients' | 'steps' | 'tags' | 'photos'> & { ingredients: string | null; steps: string | null }) | undefined;
	if (!r) return null;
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
		ingredients: r.ingredients ? JSON.parse(r.ingredients) : [],
		steps: r.steps ? JSON.parse(r.steps) : [],
		tags,
		photos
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
		input.origin
	]
		.filter(Boolean)
		.join('\n');
	db().prepare('INSERT INTO recipe_fts (title, body, recipe_id) VALUES (?, ?, ?)').run(input.title, body, recipeId);
}

export function saveRecipe(
	id: number,
	input: RecipeInput,
	opts: { status: RecipeStatus; by: string; lang?: string; /** Kategorien kamen von der KI nach der festen Liste */ tagsVersion?: number }
) {
	db().transaction(() => {
		db()
			.prepare(
				`UPDATE recipes SET status = ?, error = NULL, servings_qty = ?, servings_unit = ?, prep_min = ?, cook_min = ?,
				 rest_min = ?, source_text = ?, source_url = ?, origin = ?, course = ?, updated_by = ?, updated_by_id = ?,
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
		db()
			.prepare(
				`INSERT INTO recipe_content (recipe_id, lang, is_original, title, description, ingredients, steps, notes, updated_at)
				 VALUES (?, ?, 1, ?, ?, ?, ?, ?, datetime('now'))
				 ON CONFLICT(recipe_id, lang) DO UPDATE SET title = excluded.title, description = excluded.description,
				 ingredients = excluded.ingredients, steps = excluded.steps, notes = excluded.notes, updated_at = excluded.updated_at`
			)
			.run(id, lang, input.title, input.description, JSON.stringify(input.ingredients), JSON.stringify(input.steps), input.notes);
		setTags(id, input.tags);
		if (opts.tagsVersion) db().prepare('UPDATE recipes SET tags_version = ? WHERE id = ?').run(opts.tagsVersion, id);
		indexFts(id, { ...input, tags: canonicalTags(input.tags) });
	})();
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
			 WHERE r.status IN ('ready', 'review')`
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
			 WHERE (r.course IS NULL OR r.tags_version < ?) AND r.status IN ('review', 'ready') ORDER BY r.id LIMIT ?`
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
			.prepare(`SELECT COUNT(*) AS n FROM recipes WHERE (course IS NULL OR tags_version < ?) AND status IN ('review', 'ready')`)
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

export interface DiceCard {
	id: number;
	title: string;
	origin: string | null;
	minutes: number | null;
	thumb_photo_id: number | null;
}

const CARD_SELECT = `
	SELECT r.id, c.title, r.origin,
		NULLIF(COALESCE(r.prep_min, 0) + COALESCE(r.cook_min, 0), 0) AS minutes,
		COALESCE(r.dish_photo_id,
			(SELECT rp.photo_id FROM recipe_photos rp JOIN photos p ON p.id = rp.photo_id
				WHERE rp.recipe_id = r.id AND p.mime <> 'application/pdf' ORDER BY rp.position LIMIT 1)) AS thumb_photo_id
	FROM recipes r JOIN recipe_content c ON c.recipe_id = r.id AND c.is_original = 1
	WHERE r.status IN ('review', 'ready')`;

/** Alle Hauptgerichte, die zum Filter passen („Was koche ich heute?“). */
export function diceCandidates(opts: { vegetarian?: boolean; quick?: boolean }): DiceCard[] {
	const where = [`r.course = 'hauptgericht'`];
	if (opts.vegetarian) {
		where.push(`EXISTS (SELECT 1 FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id
			WHERE rt.recipe_id = r.id AND lower(t.key) IN ('vegetarisch', 'vegan'))`);
	}
	if (opts.quick) where.push(QUICK);
	return db().prepare(`${CARD_SELECT} AND ${where.join(' AND ')}`).all() as DiceCard[];
}

/** Ein paar beliebige Rezepte als Füllung für die Würfel-Animation. */
export function randomCards(limit: number, exclude: number[]): DiceCard[] {
	return db()
		.prepare(`${CARD_SELECT} AND r.id NOT IN (SELECT value FROM json_each(?)) ORDER BY random() LIMIT ?`)
		.all(JSON.stringify(exclude), limit) as DiceCard[];
}

export interface Neighbor {
	id: number;
	title: string;
}

/** Vorheriges/nächstes Rezept in der normalen Listen-Reihenfolge – fürs Blättern ohne Listen-Kontext. */
export function neighbors(id: number): { prev: Neighbor | null; next: Neighbor | null } {
	const list = listRecipes().filter((r) => r.status === 'ready' || r.status === 'review');
	const i = list.findIndex((r) => r.id === id);
	const pick = (r: RecipeListItem | undefined) => (r ? { id: r.id, title: r.title } : null);
	return i < 0 ? { prev: null, next: null } : { prev: pick(list[i - 1]), next: pick(list[i + 1]) };
}
