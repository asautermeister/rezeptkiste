import type { Course } from '#lib/course.ts';
import type { Ingredient, Step } from '#lib/recipe.ts';
import { USABLE } from '#lib/status.ts';
import { config } from './config.ts';
import { db } from './db.ts';
import { getRecipe, listRecipes } from './recipes.ts';

/**
 * Öffentliche Leseansicht (PUBLIC_RECIPES=1): freigegebene Rezepte ohne Anmeldung, nur lesen – mit
 * PUBLIC_SCOPE=alle alle fertigen. Jede Ausgabe (Liste, Rezept, Foto) prüft über visible().
 * Gibt bewusst nur Rezeptinhalt heraus – keine Namen der Erfasser, keinen Rohtext der Erkennung.
 */

/** SQL-Bedingung: Welche Rezepte dürfen ohne Anmeldung zu sehen sein? (Tabelle recipes als r) */
const visible = () => `r.status ${USABLE}${config.publicRecipes?.all ? '' : ' AND r.public_at IS NOT NULL'}`;

const isVisible = (id: number) => publicEnabled() && !!db().prepare(`SELECT 1 FROM recipes r WHERE r.id = ? AND ${visible()}`).get(id);

/** Stand der Freigabe für die Rezeptseite; null = öffentliche Seite ist aus */
export function shareState(id: number) {
	if (!config.publicRecipes) return null;
	const r = db().prepare('SELECT r.public_at, p.name FROM recipes r LEFT JOIN persons p ON p.id = r.public_by_id WHERE r.id = ?').get(id) as
		| { public_at: string | null; name: string | null }
		| undefined;
	return { all: config.publicRecipes.all, shared: !!r?.public_at, by: r?.public_at ? r.name : null, photos: publicPhotoMode() };
}

/** Freigeben – nur fertige oder noch ungeprüfte Rezepte. Erneutes Freigeben ändert nichts. */
export function shareRecipe(id: number, personId: number): boolean {
	db()
		.prepare(`UPDATE recipes SET public_at = datetime('now'), public_by_id = ? WHERE id = ? AND public_at IS NULL AND status ${USABLE}`)
		.run(personId, id);
	return !!db().prepare('SELECT 1 FROM recipes WHERE id = ? AND public_at IS NOT NULL').get(id);
}

export function unshareRecipe(id: number) {
	db().prepare('UPDATE recipes SET public_at = NULL, public_by_id = NULL WHERE id = ?').run(id);
}

/** Alle freigegebenen Rezepte für die Verwaltung, neueste zuerst */
export function sharedRecipes() {
	return db()
		.prepare(
			`SELECT r.id, COALESCE(c.title, '') AS title, r.public_at AS at, p.name AS by FROM recipes r
			 LEFT JOIN recipe_content c ON c.recipe_id = r.id AND c.is_original = 1
			 LEFT JOIN persons p ON p.id = r.public_by_id
			 WHERE r.public_at IS NOT NULL ORDER BY r.public_at DESC, r.id DESC`
		)
		.all() as { id: number; title: string; at: string; by: string | null }[];
}

export function publicEnabled() {
	return !!config.publicRecipes;
}

export function publicPhotoMode() {
	return config.publicRecipes?.photos ?? 'none';
}

export function isPublicPath(path: string) {
	return publicEnabled() && (path === '/oeffentlich' || path.startsWith('/oeffentlich/'));
}

/** Was die öffentliche Seite betrifft: gehört zu diesem Server und kommt nicht aus einem Backup zurück. */
const PUBLIC_SETTINGS = ['env:PUBLIC_RECIPES', 'env:PUBLIC_SCOPE', 'env:PUBLIC_PHOTOS'];

/** Einstellungen und Freigaben merken, bevor ein Backup die Datenbank ersetzt */
export function savePublicState() {
	return {
		settings: db().prepare('SELECT key, value FROM settings WHERE key IN (SELECT value FROM json_each(?))').all(JSON.stringify(PUBLIC_SETTINGS)) as {
			key: string;
			value: string;
		}[],
		shared: db()
			.prepare(
				`SELECT r.id, r.created_at, r.public_at, r.public_by_id AS by_id, p.name AS by_name
				 FROM recipes r LEFT JOIN persons p ON p.id = r.public_by_id WHERE r.public_at IS NOT NULL`
			)
			.all() as { id: number; created_at: string; public_at: string; by_id: number | null; by_name: string | null }[]
	};
}

/**
 * Nach dem Einspielen: Es gilt weiter, was hier zuletzt eingestellt und freigegeben war. Sonst wären zurückgenommene
 * Rezepte wieder öffentlich – bei Backups von vor der Auswahl sogar alle. Rezepte erkennen wir an Nummer und
 * Anlagezeit: Ein Backup von einem anderen Server hat unter derselben Nummer ein anderes Rezept.
 */
export function restorePublicState(before: ReturnType<typeof savePublicState>) {
	const d = db();
	d.transaction(() => {
		d.prepare('DELETE FROM settings WHERE key IN (SELECT value FROM json_each(?))').run(JSON.stringify(PUBLIC_SETTINGS));
		const set = d.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
		for (const s of before.settings) set.run(s.key, s.value);
		d.prepare('UPDATE recipes SET public_at = NULL, public_by_id = NULL').run();
		const share = d.prepare(
			'UPDATE recipes SET public_at = ?, public_by_id = (SELECT id FROM persons WHERE id = ? AND name = ?) WHERE id = ? AND created_at = ?'
		);
		for (const r of before.shared) share.run(r.public_at, r.by_id, r.by_name, r.id, r.created_at);
	})();
}

export interface PublicListItem {
	id: number;
	title: string;
	course: Course | null;
	origin: string | null;
	photo: number | null;
}

/** Vergleichbar machen wie der Suchindex (unicode61): klein, ohne Akzente, Wörter durch Leerzeichen getrennt */
const words = (s: string) => ` ${s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/**
 * Steht das Gesuchte in dem, was die öffentliche Seite zeigt? Der Suchindex kennt auch die Fundstelle und
 * veraltete Übersetzungen – darüber ließe sich sonst erraten, was dort steht.
 */
function publicMatch(q: string) {
	const terms = q.split(/\s+/).map((w) => words(w).trimEnd()).filter(Boolean);
	const content = db().prepare(
		`SELECT c.title, c.description, c.ingredients, c.steps, c.notes FROM recipe_content c
		 JOIN recipe_content o ON o.recipe_id = c.recipe_id AND o.is_original = 1
		 WHERE c.recipe_id = ? AND (c.is_original = 1 OR c.source_hash = o.source_hash)`
	);
	const tags = db().prepare('SELECT t.key FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id WHERE rt.recipe_id = ?').pluck();
	return (r: { id: number; origin: string | null }) => {
		const rows = content.all(r.id) as { title: string; description: string | null; ingredients: string; steps: string; notes: string | null }[];
		const text = words(
			[
				r.origin,
				...(tags.all(r.id) as string[]),
				...rows.flatMap((c) => [
					c.title,
					c.description,
					...(JSON.parse(c.ingredients) as Ingredient[]).map((i) => `${i.item} ${i.note ?? ''}`),
					...(JSON.parse(c.steps) as Step[]).map((s) => s.text),
					c.notes
				])
			].join('\n')
		);
		return terms.every((t) => text.includes(t));
	};
}

export function publicList(opts: { q?: string; course?: Course } = {}): PublicListItem[] {
	const mode = publicPhotoMode();
	const dish =
		mode === 'dish'
			? new Map(
					(db().prepare(`SELECT id, dish_photo_id FROM recipes WHERE dish_photo_id IS NOT NULL`).all() as { id: number; dish_photo_id: number }[]).map(
						(r) => [r.id, r.dish_photo_id]
					)
				)
			: null;
	const ids = new Set((db().prepare(`SELECT r.id FROM recipes r WHERE ${visible()}`).all() as { id: number }[]).map((r) => r.id));
	const match = opts.q ? publicMatch(opts.q) : () => true;
	// Ohne Anmeldung gibt es keine eigene Sprache: die erste eingestellte
	return listRecipes({ q: opts.q, courses: opts.course ? [opts.course] : undefined, sort: 'az', lang: config.recipeLanguages[0] })
		.filter((r) => ids.has(r.id) && match(r))
		.map((r) => ({
			id: r.id,
			title: r.title,
			course: r.course,
			origin: r.origin,
			photo: mode === 'all' ? r.thumb_photo_id : mode === 'dish' ? (dish!.get(r.id) ?? null) : null
		}));
}

export interface PublicRecipe {
	id: number;
	/** Sprache der gezeigten Texte */
	lang: string;
	title: string;
	description: string | null;
	course: Course | null;
	origin: string | null;
	source_url: string | null;
	servings_qty: number | null;
	servings_unit: string | null;
	prep_min: number | null;
	cook_min: number | null;
	rest_min: number | null;
	ingredients: Ingredient[];
	steps: Step[];
	notes: string | null;
	tags: string[];
	photos: number[];
}

export function publicRecipe(id: number): PublicRecipe | null {
	if (!isVisible(id)) return null;
	const r = getRecipe(id, config.recipeLanguages[0]);
	if (!r) return null;
	const mode = publicPhotoMode();
	const photos: number[] = [];
	if (mode !== 'none' && r.dish_photo_id) photos.push(r.dish_photo_id);
	if (mode === 'all') for (const p of r.photos) if (p.mime !== 'application/pdf' && !photos.includes(p.id)) photos.push(p.id);
	return {
		id: r.id,
		lang: r.lang,
		title: r.title,
		description: r.description,
		course: r.course,
		origin: r.origin,
		source_url: r.source_url,
		servings_qty: r.servings_qty,
		servings_unit: r.servings_unit,
		prep_min: r.prep_min,
		cook_min: r.cook_min,
		rest_min: r.rest_min,
		ingredients: r.ingredients,
		steps: r.steps,
		notes: r.notes,
		tags: r.tags,
		photos
	};
}

/** Darf dieses Foto öffentlich ausgeliefert werden? Nur Fotos sichtbarer Rezepte, je nach Schalter. */
export function isPublicPhoto(photoId: number) {
	const mode = publicPhotoMode();
	if (mode === 'none') return false;
	const asDish = db().prepare(`SELECT 1 FROM recipes r WHERE r.dish_photo_id = ? AND ${visible()} LIMIT 1`).get(photoId);
	if (asDish) return true;
	if (mode !== 'all') return false;
	return !!db()
		.prepare(
			`SELECT 1 FROM recipe_photos rp JOIN recipes r ON r.id = rp.recipe_id JOIN photos p ON p.id = rp.photo_id
			 WHERE rp.photo_id = ? AND ${visible()} AND p.mime <> 'application/pdf' LIMIT 1`
		)
		.get(photoId);
}
