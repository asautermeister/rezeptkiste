// Sprachneutrale Einheiten-Codes. Anzeige-Labels pro Sprache, Umrechnung über Basiseinheiten.

export type Dimension = 'mass' | 'volume' | 'count' | 'other';

interface UnitDef {
	dim: Dimension;
	/** Faktor zur Basiseinheit (g bzw. ml); undefined = nicht umrechenbar */
	base?: number;
	label: { de: [string, string]; en: [string, string] }; // [Singular, Plural]
}

export const UNITS = {
	g: { dim: 'mass', base: 1, label: { de: ['g', 'g'], en: ['g', 'g'] } },
	kg: { dim: 'mass', base: 1000, label: { de: ['kg', 'kg'], en: ['kg', 'kg'] } },
	mg: { dim: 'mass', base: 0.001, label: { de: ['mg', 'mg'], en: ['mg', 'mg'] } },
	pound_de: { dim: 'mass', base: 500, label: { de: ['Pfund', 'Pfund'], en: ['German pound', 'German pounds'] } },
	lot: { dim: 'mass', base: 16.67, label: { de: ['Lot', 'Lot'], en: ['Lot', 'Lot'] } },
	lb: { dim: 'mass', base: 453.6, label: { de: ['lb', 'lb'], en: ['lb', 'lb'] } },
	oz: { dim: 'mass', base: 28.35, label: { de: ['oz', 'oz'], en: ['oz', 'oz'] } },
	ml: { dim: 'volume', base: 1, label: { de: ['ml', 'ml'], en: ['ml', 'ml'] } },
	cl: { dim: 'volume', base: 10, label: { de: ['cl', 'cl'], en: ['cl', 'cl'] } },
	dl: { dim: 'volume', base: 100, label: { de: ['dl', 'dl'], en: ['dl', 'dl'] } },
	l: { dim: 'volume', base: 1000, label: { de: ['l', 'l'], en: ['l', 'l'] } },
	schoppen: { dim: 'volume', base: 500, label: { de: ['Schoppen', 'Schoppen'], en: ['Schoppen', 'Schoppen'] } },
	tsp: { dim: 'volume', base: 5, label: { de: ['TL', 'TL'], en: ['tsp', 'tsp'] } },
	tbsp: { dim: 'volume', base: 15, label: { de: ['EL', 'EL'], en: ['tbsp', 'tbsp'] } },
	cup: { dim: 'volume', base: 240, label: { de: ['Cup', 'Cups'], en: ['cup', 'cups'] } },
	cup_de: { dim: 'volume', base: 150, label: { de: ['Tasse', 'Tassen'], en: ['cup (German)', 'cups (German)'] } },
	glass: { dim: 'volume', base: 200, label: { de: ['Glas', 'Gläser'], en: ['glass', 'glasses'] } },
	fl_oz: { dim: 'volume', base: 29.57, label: { de: ['fl oz', 'fl oz'], en: ['fl oz', 'fl oz'] } },
	piece: { dim: 'count', label: { de: ['', ''], en: ['', ''] } },
	pinch: { dim: 'other', label: { de: ['Prise', 'Prisen'], en: ['pinch', 'pinches'] } },
	knife_tip: { dim: 'other', label: { de: ['Msp.', 'Msp.'], en: ['knife tip', 'knife tips'] } },
	dash: { dim: 'other', label: { de: ['Schuss', 'Schuss'], en: ['dash', 'dashes'] } },
	drop: { dim: 'other', label: { de: ['Tropfen', 'Tropfen'], en: ['drop', 'drops'] } },
	bunch: { dim: 'other', label: { de: ['Bund', 'Bund'], en: ['bunch', 'bunches'] } },
	sprig: { dim: 'other', label: { de: ['Zweig', 'Zweige'], en: ['sprig', 'sprigs'] } },
	slice: { dim: 'other', label: { de: ['Scheibe', 'Scheiben'], en: ['slice', 'slices'] } },
	clove: { dim: 'other', label: { de: ['Zehe', 'Zehen'], en: ['clove', 'cloves'] } },
	can: { dim: 'other', label: { de: ['Dose', 'Dosen'], en: ['can', 'cans'] } },
	packet: { dim: 'other', label: { de: ['Päckchen', 'Päckchen'], en: ['packet', 'packets'] } },
	cube: { dim: 'other', label: { de: ['Würfel', 'Würfel'], en: ['cube', 'cubes'] } },
	handful: { dim: 'other', label: { de: ['Handvoll', 'Handvoll'], en: ['handful', 'handfuls'] } },
	head: { dim: 'other', label: { de: ['Kopf', 'Köpfe'], en: ['head', 'heads'] } },
	stick: { dim: 'other', label: { de: ['Stange', 'Stangen'], en: ['stick', 'sticks'] } },
	sheet: { dim: 'other', label: { de: ['Blatt', 'Blatt'], en: ['sheet', 'sheets'] } }
} as const satisfies Record<string, UnitDef>;

export type UnitCode = keyof typeof UNITS;
export const UNIT_CODES = Object.keys(UNITS) as [UnitCode, ...UnitCode[]];

export type Lang = 'de' | 'en';
export type UnitSystem = 'original' | 'metric';

export function unitLabel(code: UnitCode | null | undefined, qty: number | null, lang: Lang = 'de') {
	if (!code) return '';
	const def: UnitDef = UNITS[code];
	const [one, many] = def.label[lang];
	return qty !== null && qty > 1 ? many : one;
}

/** Wandelt in metrische Einheiten um (g/kg, ml/l). Nicht umrechenbare Einheiten bleiben. */
export function toMetric(qty: number | null, unit: UnitCode | null): { qty: number | null; unit: UnitCode | null } {
	if (qty === null || !unit) return { qty, unit };
	const def: UnitDef = UNITS[unit];
	if (def.base === undefined) return { qty, unit };
	// Löffel bleiben Löffel – das ist in der Küche praktischer als ml
	if (unit === 'tsp' || unit === 'tbsp') return { qty, unit };
	const base = qty * def.base;
	if (def.dim === 'mass') return base >= 1000 ? { qty: base / 1000, unit: 'kg' } : { qty: base, unit: 'g' };
	if (def.dim === 'volume') return base >= 1000 ? { qty: base / 1000, unit: 'l' } : { qty: base, unit: 'ml' };
	return { qty, unit };
}

const FRACTIONS: [number, string][] = [
	[0.25, '¼'],
	[1 / 3, '⅓'],
	[0.5, '½'],
	[2 / 3, '⅔'],
	[0.75, '¾']
];

/** Hübsche Mengenanzeige: Brüche für kleine Werte, sinnvolles Runden für große. */
export function formatQty(qty: number | null, lang: Lang = 'de'): string {
	if (qty === null) return '';
	const whole = Math.floor(qty);
	const frac = qty - whole;
	if (qty < 10) {
		// eng gefasst, sonst würde aus 0,1 g ein Achtel
		if (Math.abs(frac - 1 / 8) < 0.005) return whole > 0 ? `${whole}⅛` : '⅛';
		for (const [v, s] of FRACTIONS) {
			if (Math.abs(frac - v) < 0.04) return whole > 0 ? `${whole}${s}` : s;
		}
	}
	let rounded: number;
	if (qty >= 100) rounded = Math.round(qty / 5) * 5;
	else if (qty >= 10) rounded = Math.round(qty);
	else if (qty >= 0.1) rounded = Math.round(qty * 10) / 10;
	else rounded = Number(qty.toPrecision(1)); // z. B. ein Viertel von 0,1 g Hefe, nicht „0“
	return rounded.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US');
}
