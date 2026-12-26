import { DEFAULT_UI_LANG, locale, translate, type UiLang } from './i18n/index.ts';
/**
 * Backen: Phasen aus den Schritten eines Rezepts vorschlagen und Zeiten anzeigen. Läuft im Browser und
 * auf dem Server – die Uhrzeiten aber nur im Browser formatieren (Zeitzone des Handys, nicht des Servers).
 */
import { findDurations } from './duration.ts';
import { canonicalTags } from './tags.ts';

/** Kategorien mit Gehzeiten oder Ofen, auch wenn das Rezept als Hauptgericht zählt (Pizza, Dampfnudeln) */
const BAKING_TAGS = new Set(['Brot & Brötchen', 'Hefeteig', 'Sauerteig', 'Kuchen', 'Torte', 'Plätzchen']);

/** Wird das gebacken? Noch nicht eingeordnete Rezepte (ohne Gang) gelten als möglich. */
export const isBaking = (r: { course: string | null; tags: string[] }) =>
	!r.course || r.course === 'gebaeck' || canonicalTags(r.tags).some((tag) => BAKING_TAGS.has(tag));

export interface PhaseSuggestion {
	/** Nummer des Schritts im Rezept (ab 1) */
	step: number;
	label: string;
	seconds: number;
}

/** Höchstens 2 Tage pro Phase – mehr ist ein Tippfehler. */
export const MAX_PHASE_SECONDS = 48 * 3600;

/** Kurzer Name einer Phase aus dem Schritt: „Stockgare: 4–5 Stunden …“ → „Stockgare“. */
export function phaseLabel(text: string): string {
	const t = text.trim();
	const colon = t.indexOf(':');
	if (colon > 0 && colon <= 40) return t.slice(0, colon).trim();
	const first = t.split(/[.,;:(]/)[0].trim();
	const words = first.split(/\s+/);
	return words.length <= 6 ? first : `${words.slice(0, 5).join(' ')} …`;
}

/** Jeder Schritt mit Zeitangabe wird eine Phase; Dauer = erste Zeit im Schritt. */
export function suggestPhases(steps: { text: string }[]): PhaseSuggestion[] {
	return steps.flatMap((s, i) => {
		const d = findDurations(s.text)[0];
		return d ? [{ step: i + 1, label: phaseLabel(s.text), seconds: d.seconds }] : [];
	});
}

/** Dauer fürs Eingabefeld: 4 Std. 30 Min. → „4:30“ */
export function toHM(seconds: number): string {
	const m = Math.round(seconds / 60);
	return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** „4:30“ (Std:Min), „1,5“ (Stunden) oder „45“ (Minuten) → Sekunden; null = unlesbar oder nicht 1 Min. bis 48 Std. */
export function parseHM(v: string): number | null {
	const t = v.trim().replace(/\s*h$/i, '');
	let min: number;
	let m: RegExpMatchArray | null;
	if ((m = t.match(/^(\d{1,2}):([0-5]\d)$/))) min = Number(m[1]) * 60 + Number(m[2]);
	else if ((m = t.match(/^(\d{1,2})[.,](\d{1,2})$/))) min = Math.round(parseFloat(`${m[1]}.${m[2]}`) * 60);
	else if ((m = t.match(/^\d{1,4}$/))) min = Number(t);
	else return null;
	const s = min * 60;
	return s >= 60 && s <= MAX_PHASE_SECONDS ? s : null;
}

/** Zeit für Handgriffe vor jeder Phase (Kneten, Formen, Vorheizen), wenn nichts anderes angegeben ist */
export const DEFAULT_BUFFER_MIN = 10;

/**
 * Vom gewünschten Ende zurückrechnen: Vor jeder Phase liegt der Puffer, die letzte endet genau am Ziel.
 * begins = Beginn jeder Phase, start = wann man mit den Handgriffen zur ersten Phase anfängt.
 */
export function planBackwards(end: number, seconds: number[], bufferSeconds: number): { start: number; begins: number[] } {
	const begins: number[] = [];
	let t = end;
	for (let i = seconds.length - 1; i >= 0; i--) {
		t -= seconds[i] * 1000;
		begins[i] = t;
		t -= bufferSeconds * 1000;
	}
	return { start: t, begins };
}

/** Datum und Uhrzeit für Eingabefelder in Ortszeit. Nur im Browser aufrufen. */
export function toInputs(ms: number): { date: string; time: string } {
	const d = new Date(ms);
	const p = (n: number) => String(n).padStart(2, '0');
	return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

/** Eingaben (Ortszeit) → Zeitpunkt; null = unvollständig */
export function fromInputs(date: string, time: string): number | null {
	if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d/.test(time)) return null;
	const ms = new Date(`${date}T${time}`).getTime();
	return Number.isFinite(ms) ? ms : null;
}

/** Restzeit: „4:34 h“ ab einer Stunde, sonst „34 Min.“ (aufgerundet, damit 0 erst bei Ablauf kommt) */
export function remainingLabel(ms: number, lang: UiLang = DEFAULT_UI_LANG): string {
	const min = Math.max(1, Math.ceil(ms / 60_000));
	return min >= 60 ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h` : translate(lang, 'bake.min', min);
}

/** Countdown mit Sekunden: „2:34:12“ bzw. „4:05“ */
export function countdown(ms: number): string {
	const s = Math.max(0, Math.ceil(ms / 1000));
	const h = Math.floor(s / 3600);
	const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
	const ss = String(s % 60).padStart(2, '0');
	return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

const dayStart = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

/** Uhrzeit (24 h) – mit „morgen“ oder Wochentag, wenn nicht heute. Nur im Browser aufrufen. */
export function clockLabel(ms: number, now: number, lang: UiLang = DEFAULT_UI_LANG): string {
	const time = new Date(ms).toLocaleTimeString(locale(lang), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
	const days = Math.round((dayStart(ms) - dayStart(now)) / 86_400_000);
	if (days === 0) return time;
	if (days === 1) return translate(lang, 'bake.tomorrow', time);
	if (days === -1) return translate(lang, 'bake.yesterday', time);
	return `${new Date(ms).toLocaleDateString(locale(lang), { weekday: 'short', day: 'numeric', month: 'numeric' })} ${time}`;
}

/** Datum fürs Backprotokoll: „21.12.2026“ */
export const dateLabel = (ms: number, lang: UiLang = DEFAULT_UI_LANG) => new Date(ms).toLocaleDateString(locale(lang));
