const UNICODE_FRACTIONS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };

/** Liest Mengen wie "1,5", "1/2", "1 ½", "½". Leer -> null, Unsinn -> NaN. */
export function parseQty(input: string): number | null {
	const s = input.trim().replace(',', '.');
	if (!s) return null;
	let total = 0;
	for (const part of s.split(/\s+/)) {
		const m = part.match(/^(\d+(?:\.\d+)?)?([¼½¾⅓⅔⅛])?$/);
		if (m && (m[1] || m[2])) {
			total += (m[1] ? Number(m[1]) : 0) + (m[2] ? UNICODE_FRACTIONS[m[2]] : 0);
			continue;
		}
		const f = part.match(/^(\d+)\/(\d+)$/);
		if (f && Number(f[2]) !== 0) {
			total += Number(f[1]) / Number(f[2]);
			continue;
		}
		return NaN;
	}
	return total;
}

export function qtyToInput(q: number | null): string {
	if (q === null) return '';
	return String(Math.round(q * 1000) / 1000).replace('.', ',');
}

/** Menge mit optionaler Spanne: "2-3" / "2–3" -> [2, 3], "2" -> [2, null]. */
export function parseRange(input: string): [number | null, number | null] {
	const [a, b, ...rest] = input.split(/\s*[-–]\s*/);
	if (rest.length) return [NaN, NaN];
	return [parseQty(a ?? ''), b === undefined ? null : parseQty(b)];
}
