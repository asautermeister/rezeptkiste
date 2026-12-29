/**
 * Zeitangaben in Zubereitungsschritten finden („50 Minuten backen“, „1 Std. 20 Min. schmoren“,
 * „eine halbe Stunde ruhen lassen“, „10–15 Min.“) – für die Timer-Knöpfe.
 * Bei Spannen zählt der untere Wert: lieber früher nachschauen als anbrennen lassen.
 */
export interface Duration {
	/** Sekunden für den Timer */
	seconds: number;
	/** kurz für den Knopf, z. B. „50 Min.“ oder „1 Std. 20 Min.“ */
	label: string;
	/** Stelle im Text (Anfang und Ende) */
	start: number;
	end: number;
}

const WORDS: Record<string, number> = {
	ein: 1,
	eine: 1,
	einer: 1,
	einen: 1,
	zwei: 2,
	drei: 3,
	vier: 4,
	fünf: 5,
	sechs: 6,
	sieben: 7,
	acht: 8,
	neun: 9,
	zehn: 10,
	zwölf: 12,
	fünfzehn: 15,
	zwanzig: 20,
	dreißig: 30,
	vierzig: 40,
	anderthalb: 1.5,
	eineinhalb: 1.5,
	zweieinhalb: 2.5
};
const FRAC: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };

// Leerzeichen nur zusammen mit dem Bruch: Mehrere „\s*“ hintereinander bremsen bei sehr vielen Leerzeichen stark
const NUM = `(?:\\d+(?:[.,]\\d+)?(?:\\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔]|${Object.keys(WORDS).join('|')})`;
const UNIT = `(stunden|stunde|std\\.?|h|minuten|minute|min\\.?|hours?|hrs?\\.?|minutes?|mins?\\.?)`;
// „10–15 Minuten“, „10 bis 15 Min.“, „1 Stunde“, „eine halbe Stunde“
const RE = new RegExp(
	`(?<![\\wäöüß])(${NUM})(?:\\s*(?:-|–|bis|to)\\s*(${NUM}))?\\s*(halbe[nr]?\\s+)?${UNIT}(?![a-zäöüß])` +
		`|(?<![\\wäöüß])(eine[rn]?\\s+)?(halbe[nr]?\\s+stunde|viertelstunde|dreiviertelstunde)(?![a-zäöüß])`,
	'gi'
);

function num(s: string): number {
	const t = s.trim().toLowerCase();
	if (t in WORDS) return WORDS[t];
	if (t in FRAC) return FRAC[t];
	const m = t.match(/^(\d+(?:[.,]\d+)?)\s*([½¼¾⅓⅔])?$/);
	if (!m) return NaN;
	return parseFloat(m[1].replace(',', '.')) + (m[2] ? FRAC[m[2]] : 0);
}

export function formatDuration(seconds: number): string {
	const m = Math.round(seconds / 60);
	if (m < 60) return `${m} Min.`;
	const h = Math.floor(m / 60);
	return m % 60 ? `${h} Std. ${m % 60} Min.` : `${h} Std.`;
}

export function findDurations(text: string): Duration[] {
	const found: { start: number; end: number; seconds: number; unit: 'h' | 'm' }[] = [];
	for (const m of text.matchAll(RE)) {
		let seconds: number;
		let unit: 'h' | 'm';
		if (m[6]) {
			const w = m[6].toLowerCase();
			seconds = w.startsWith('halb') ? 1800 : w.startsWith('viertel') ? 900 : 2700;
			unit = 'm';
		} else {
			let n = num(m[1]);
			if (m[3]) n = n * 0.5; // „eine halbe Stunde“
			const u = m[4].toLowerCase();
			unit = u.startsWith('h') || u.startsWith('s') ? 'h' : 'm';
			seconds = n * (unit === 'h' ? 3600 : 60);
		}
		if (!Number.isFinite(seconds) || seconds < 60 || seconds > 24 * 3600) continue;
		found.push({ start: m.index!, end: m.index! + m[0].length, seconds, unit });
	}
	// „1 Stunde (und) 20 Minuten“ ist ein Timer, nicht zwei
	const merged: Duration[] = [];
	for (let i = 0; i < found.length; i++) {
		const a = found[i];
		const b = found[i + 1];
		if (b && a.unit === 'h' && b.unit === 'm' && /^(und|and|,)?$/i.test(text.slice(a.end, b.start).trim())) {
			merged.push({ seconds: a.seconds + b.seconds, label: formatDuration(a.seconds + b.seconds), start: a.start, end: b.end });
			i++;
		} else merged.push({ seconds: a.seconds, label: formatDuration(a.seconds), start: a.start, end: a.end });
	}
	// gleiche Dauer im selben Schritt nur einmal
	return merged.filter((d, i) => merged.findIndex((x) => x.seconds === d.seconds) === i);
}
