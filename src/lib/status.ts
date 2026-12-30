export type RecipeStatus = 'processing' | 'review' | 'ready' | 'error';

/** Liegt das Rezept lesbar vor? Auch ungeprüfte zählen, nur laufende und fehlgeschlagene Erkennungen nicht. */
export const isUsable = (status: RecipeStatus) => status === 'ready' || status === 'review';

/** Dieselbe Bedingung für SQL, hinter der Spalte: `r.status ${USABLE}` */
export const USABLE = `IN ('ready', 'review')`;
