import { json } from '@sveltejs/kit';
import { randomInt } from 'node:crypto';
import { drawDish, drawOptions, randomCards, type DiceCard } from '#lib/server/recipes.ts';
import type { RequestHandler } from './$types';
import { requireFeature } from '#lib/server/features.ts';

const REEL = 12;

function shuffle<T>(list: T[]): T[] {
	const a = [...list];
	for (let i = a.length - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

/**
 * „Was koche ich heute?“: zieht zufällig ein Hauptgericht.
 * ?veg=1 nur vegetarisch, ?schnell=1 höchstens 30 Min., ?ohne=1,2,3 kürzlich gezogene (zählen nur, solange noch etwas übrig bleibt).
 */
export const GET: RequestHandler = ({ url, locals }) => {
	requireFeature('wuerfeln');
	const lang = locals.user?.lang;
	const { pool, winner } = drawDish({ ...drawOptions(url.searchParams), lang });
	if (!winner) return json({ count: 0, winner: null, reel: [] });

	// Fürs Durchlaufen: andere Treffer zuerst, notfalls mit beliebigen Rezepten aufgefüllt
	let reel: DiceCard[] = shuffle(pool.filter((r) => r.id !== winner.id)).slice(0, REEL);
	if (reel.length < REEL) reel = shuffle([...reel, ...randomCards(REEL - reel.length, [winner.id, ...reel.map((r) => r.id)], lang)]);

	return json({ count: pool.length, winner, reel });
};
