/**
 * Gesamtzeit ohne Ruhezeit. Stehen Vorbereitung und Garen beide im Rezept, zählt ihre Summe. Fehlt eine, zählt die
 * Schätzung (est_min), und ohne Schätzung ist das Bekannte nur eine Untergrenze.
 * Dieselbe Regel gibt es als SQL für Filter und Würfel: TOTAL_MIN in recipes.ts.
 */
export interface Times {
	prep_min: number | null;
	cook_min: number | null;
	est_min: number | null;
}
export type TotalKind = 'exact' | 'estimated' | 'at_least';

export function totalTime(r: Times): { min: number; kind: TotalKind } | null {
	const known = (r.prep_min ?? 0) + (r.cook_min ?? 0);
	const exact = r.prep_min !== null && r.cook_min !== null;
	if (!exact && r.est_min) return { min: Math.max(r.est_min, known), kind: 'estimated' };
	return known ? { min: known, kind: exact ? 'exact' : 'at_least' } : null;
}
