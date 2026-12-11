import { json } from '@sveltejs/kit';
import { randomInt } from 'node:crypto';
import { diceCandidates, randomCards, type DiceCard } from '#lib/server/recipes.ts';
import type { RequestHandler } from './$types';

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
export const GET: RequestHandler = ({ url }) => {
	const pool = diceCandidates({ vegetarian: url.searchParams.get('veg') === '1', quick: url.searchParams.get('schnell') === '1' });
	if (!pool.length) return json({ count: 0, winner: null, reel: [] });

	const recent = new Set((url.searchParams.get('ohne') ?? '').split(',').map(Number).filter(Number.isInteger));
	const fresh = pool.filter((r) => !recent.has(r.id));
	const choices = fresh.length ? fresh : pool;
	const winner = choices[randomInt(choices.length)];

	// Fürs Durchlaufen: andere Treffer zuerst, notfalls mit beliebigen Rezepten aufgefüllt
	let reel: DiceCard[] = shuffle(pool.filter((r) => r.id !== winner.id)).slice(0, REEL);
	if (reel.length < REEL) reel = shuffle([...reel, ...randomCards(REEL - reel.length, [winner.id, ...reel.map((r) => r.id)])]);

	return json({ count: pool.length, winner, reel });
};
