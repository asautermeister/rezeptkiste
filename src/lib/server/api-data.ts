/**
 * Was die Schnittstelle liefert. Bewusst eigene Abfragen statt der Daten der Oberfläche: Hier steht jedes
 * Feld einzeln, damit nichts versehentlich nach außen gelangt (Notizen, Fotos, Konten).
 */
import { translate } from '#lib/i18n/index.ts';
import { addDays, isDay, today } from '#lib/plan.ts';
import { config } from './config.ts';
import { cleanUp } from './cook-timers.ts';
import { db } from './db.ts';
import { contentOn, drawDish, type drawOptions } from './recipes.ts';
import { latestShoppingList } from './shopping.ts';

export const MAX_DAYS = 92;
const iso = (ms: number) => new Date(ms).toISOString();
/** SQLite datetime('now') ist UTC ohne Kennzeichnung */
const isoFromDb = (s: string) => iso(Date.parse(`${s.replace(' ', 'T')}Z`));

const recipeRef = (id: number | null, title: string, origin: string) => ({ id, title, url: id === null ? null : `${origin}/rezept/${id}` });

/** Zeitraum aus der Adresse: ohne Angabe heute und die 6 Tage danach. null = ungültig. */
export function planRange(from: string | null, to: string | null): { from: string; to: string } | null {
	const a = from ?? today();
	if (!isDay(a)) return null;
	const b = to ?? addDays(a, 6);
	return isDay(b) && b >= a && b < addDays(a, MAX_DAYS) ? { from: a, to: b } : null;
}

/** Jeder Tag des Zeitraums, auch leere – der erste ist also immer `from`. */
export function planDays(from: string, to: string, origin: string) {
	const rows = db()
		.prepare(
			`SELECT p.id, p.day, p.recipe_id, COALESCE(p.servings, r.servings_qty) AS servings, r.servings_unit,
				r.course, r.prep_min, r.cook_min, r.rest_min, COALESCE(c.title, '') AS title
			 FROM plan_entries p
			 JOIN recipes r ON r.id = p.recipe_id
			 LEFT JOIN recipe_content c ON ${contentOn(config.recipeLanguages[0])}
			 WHERE p.day BETWEEN ? AND ?
			 ORDER BY p.day, p.position, p.id`
		)
		.all(from, to) as {
		id: number; day: string; recipe_id: number; servings: number | null; servings_unit: string | null;
		course: string | null; prep_min: number | null; cook_min: number | null; rest_min: number | null; title: string;
	}[];
	const days: { date: string; entries: object[] }[] = [];
	for (let d = from; d <= to; d = addDays(d, 1)) {
		days.push({
			date: d,
			entries: rows
				.filter((x) => x.day === d)
				.map((x) => ({
					id: x.id,
					recipe: recipeRef(x.recipe_id, x.title, origin),
					course: x.course,
					servings: x.servings,
					servings_unit: x.servings_unit,
					prep_min: x.prep_min,
					cook_min: x.cook_min,
					rest_min: x.rest_min
				}))
		});
	}
	return days;
}

/**
 * Laufende Backphasen aller Personen im Haushalt, die früheste zuerst. Abgelaufene bleiben dabei, bis
 * jemand weiterschaltet. Gesperrte Personen fehlen: Ihre Backvorgänge kann niemand mehr beenden.
 */
export function bakeTimers(origin: string) {
	const rows = db()
		.prepare(
			`SELECT b.id, b.recipe_id, b.title, p.name AS person, f.position, f.label, f.started_at, f.ends_at,
				(SELECT count(*) FROM bake_phases x WHERE x.bake_id = b.id) AS phases,
				(SELECT count(*) FROM bake_phases x WHERE x.bake_id = b.id AND x.position <= f.position) AS phase,
				(SELECT x.label FROM bake_phases x WHERE x.bake_id = b.id AND x.position > f.position ORDER BY x.position LIMIT 1) AS next
			 FROM bakes b
			 JOIN persons p ON p.id = b.person_id AND p.disabled = 0
			 JOIN bake_phases f ON f.bake_id = b.id AND f.position =
				(SELECT min(x.position) FROM bake_phases x WHERE x.bake_id = b.id AND x.started_at IS NOT NULL AND x.done_at IS NULL)
			 WHERE b.status = 'running' AND f.ends_at IS NOT NULL
			 ORDER BY f.ends_at, b.id`
		)
		.all() as {
		id: number; recipe_id: number | null; title: string; person: string; position: number; label: string;
		started_at: number; ends_at: number; phases: number; phase: number; next: string | null;
	}[];
	return rows.map((x) => ({
		id: `bake-${x.id}-${x.position}`,
		kind: 'bake',
		label: x.label,
		person: x.person,
		recipe: recipeRef(x.recipe_id, x.title, origin),
		phase: x.phase,
		phases: x.phases,
		next: x.next,
		started_at: iso(x.started_at),
		ends_at: iso(x.ends_at)
	}));
}

/** Koch-Timer aller Personen. Abgelaufene bleiben, bis jemand sie ausschaltet, höchstens aber 10 Minuten. */
export function cookTimers(origin: string) {
	cleanUp();
	const rows = db()
		.prepare(
			`SELECT k.id, k.recipe_id, COALESCE(c.title, '') AS title, p.name AS person, k.step, k.seconds, k.started_at, k.ends_at
			 FROM cook_timers k
			 JOIN persons p ON p.id = k.person_id AND p.disabled = 0
			 JOIN recipes r ON r.id = k.recipe_id
			 LEFT JOIN recipe_content c ON ${contentOn(config.recipeLanguages[0])}
			 ORDER BY k.ends_at, k.id`
		)
		.all() as { id: number; recipe_id: number; title: string; person: string; step: number; seconds: number; started_at: number; ends_at: number }[];
	return rows.map((x) => ({
		id: `cook-${x.id}`,
		kind: 'cook',
		label: translate(config.uiLanguage, 'timer.step', x.step),
		person: x.person,
		recipe: recipeRef(x.recipe_id, x.title, origin),
		step: x.step,
		seconds: x.seconds,
		// Gibt es nur beim Backen; hier leer, damit alle Einträge diese Felder haben
		phase: null,
		phases: null,
		next: null,
		started_at: iso(x.started_at),
		ends_at: iso(x.ends_at)
	}));
}

export function shoppingList(origin: string) {
	const l = latestShoppingList();
	return (
		l && {
			id: l.id,
			title: l.title,
			url: `${origin}/einkaufsliste/${l.id}`,
			from: l.from_day,
			to: l.to_day,
			created_at: isoFromDb(l.created_at),
			total: l.total,
			open: l.open,
			entries: l.items.map((i) => ({ id: i.id, text: i.text, note: i.note, done: i.done === 1 }))
		}
	);
}

/** Ein zufälliges Hauptgericht; `count` = wie viele zum Filter passen, `recipe` null = keins */
export function suggestion(opts: ReturnType<typeof drawOptions>, origin: string) {
	const { pool, winner } = drawDish({ ...opts, lang: config.recipeLanguages[0] });
	return { count: pool.length, recipe: winner && recipeRef(winner.id, winner.title, origin), minutes: winner?.minutes ?? null };
}
