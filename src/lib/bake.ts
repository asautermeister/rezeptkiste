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

/** Längster Name einer Phase – er steht auch in der Leiste über dem Rezept und in Home Assistant */
export const MAX_PHASE_LABEL = 60;

/** Ganze Wörter suchen; \b kennt keine Umlaute */
const word = (re: string) => new RegExp(`(?<!\\p{L})(?:${re})(?!\\p{L})`, 'giu');

/** Typische Tätigkeiten beim Backen → Name der Phase, in der Sprache des Rezepts */
const ACTIVITIES: Record<'de' | 'en', [RegExp, string][]> = {
	de: [
		[word('stockgare'), 'Stockgare'],
		[word('stückgare|endgare'), 'Stückgare'],
		[word('autolyse'), 'Autolyse'],
		[word('(?:im|in den|in einem) kühlschrank'), 'Kühlschrank'],
		[word('kalt ?stellen|kühl ?stellen|kalt ?gestellt|kühlen|durchkühlen'), 'Kalt stellen'],
		[word('(?:auf)?gehen'), 'Gehen lassen'],
		[word('ruhen|rasten|entspannen'), 'Ruhen lassen'],
		[word('(?:aus|auf)?quellen'), 'Quellen lassen'],
		[word('reifen|fermentieren'), 'Reifen lassen'],
		[word('dehnen|falten'), 'Dehnen und falten'],
		[word('(?:ver|durch|ein|unter)?kneten'), 'Kneten'],
		[word('(?:ver|glatt)?rühren'), 'Rühren'],
		[word('(?:auf|steif)?schlagen'), 'Schlagen'],
		[word('blind ?backen'), 'Blindbacken'],
		[word('vorbacken'), 'Vorbacken'],
		[word('(?:aus|fertig|weiter)?backen|gebacken'), 'Backen'],
		[word('vorheizen|aufheizen'), 'Vorheizen'],
		[word('(?:ab|aus)kühlen'), 'Abkühlen lassen'],
		[word('köcheln'), 'Köcheln'],
		[word('(?:auf|ein)?kochen'), 'Kochen'],
		[word('einweichen'), 'Einweichen'],
		[word('trocknen'), 'Trocknen']
	],
	en: [
		[word('bulk ferment(?:ation|ing)?'), 'Bulk fermentation'],
		[word('autolyse'), 'Autolyse'],
		[word('(?:in the|in a) (?:fridge|refrigerator)|refrigerate|chill'), 'Chill'],
		[word('rise'), 'Rise'],
		[word('prove|proof|proving|proofing'), 'Prove'],
		[word('(?<!the )rest'), 'Rest'],
		[word('ferment'), 'Ferment'],
		[word('stretch|fold'), 'Stretch and fold'],
		[word('knead'), 'Knead'],
		[word('stir|mix|whisk|beat'), 'Mix'],
		[word('blind[- ]bake'), 'Blind-bake'],
		[word('bake'), 'Bake'],
		[word('preheat'), 'Preheat'],
		[word('cool'), 'Cool'],
		[word('simmer'), 'Simmer'],
		[word('boil'), 'Boil'],
		[word('soak'), 'Soak']
	]
};
const GERMAN = word('der|die|das|den|dem|ein|eine|einen|einem|und|mit|im|bei|auf|für|bis|zu|lassen|ca|minuten?|stunden?|std');
const ENGLISH = word('the|a|and|with|for|at|until|to|of|it|let|about|minutes?|hours?|mins|hrs?');
/** Ab hier folgt schon der nächste Handgriff */
const THEN = word('dann|danach|anschließend|then');
/** Ruhezeiten: Dafür zählt, ob der Teig kalt steht */
const RESTING = new Set(['Gehen lassen', 'Ruhen lassen', 'Reifen lassen', 'Quellen lassen']);

/** Was passiert in dieser Zeit? Sucht im Satz mit der Zeitangabe; null = nichts Bekanntes gefunden. */
function activityAt(text: string, d: { start: number; end: number }): string | null {
	// Satzgrenzen nur außerhalb der Zeitangabe („45 Min. backen“)
	let before = text.slice(0, d.start).split(/[.!?;]\s+(?=\p{Lu})|\n/u).at(-1)!;
	let after = text.slice(d.end).split(/[.!?;]\s+(?=\p{Lu})|\n/u)[0];
	const sentence = before + text.slice(d.start, d.end) + after;
	const en = (sentence.match(ENGLISH)?.length ?? 0) > (sentence.match(GERMAN)?.length ?? 0);
	after = after.split(THEN)[0];
	before = before.split(THEN).at(-1)!;

	const hits = (s: string) =>
		ACTIVITIES[en ? 'en' : 'de'].flatMap(([re, label]) => [...s.matchAll(re)].map((m) => ({ at: m.index, label }))).sort((a, b) => a.at - b.at);
	// Deutsch steht das Verb hinter der Zeit („60 Minuten gehen lassen“), Englisch davor („bake for 45 minutes“)
	const next = hits(after)[0]?.label;
	const last = hits(before).at(-1)?.label;
	const label = (en ? (last ?? next) : (next ?? last)) ?? null;
	return label && RESTING.has(label) && hits(before + ' ' + after).some((h) => h.label === 'Kühlschrank') ? 'Kühlschrank' : label;
}

/**
 * Kurzer Name einer Phase aus dem Schritt: „Stockgare: 4–5 Stunden …“ → „Stockgare“,
 * „Den Teig 60 Minuten gehen lassen“ → „Gehen lassen“, sonst die ersten Wörter.
 */
export function phaseLabel(text: string, d?: { start: number; end: number }): string {
	const t = text.trim();
	const colon = t.indexOf(':');
	if (colon > 0 && colon <= 40) return t.slice(0, colon).trim();
	const known = d && activityAt(text, d);
	if (known) return known;
	const first = t.split(/[.,;:(]/)[0].trim();
	const words = first.split(/\s+/);
	return words.length <= 6 ? first : `${words.slice(0, 5).join(' ')} …`;
}

/** Selbst vergebener Name: aufgeräumt und gekürzt; leer = Vorschlag behalten */
export const cleanLabel = (input: string, suggestion: string) =>
	[...input.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()].slice(0, MAX_PHASE_LABEL).join('').trim() || suggestion;

/** Jeder Schritt mit Zeitangabe wird eine Phase; Dauer = erste Zeit im Schritt. */
export function suggestPhases(steps: { text: string }[]): PhaseSuggestion[] {
	return steps.flatMap((s, i) => {
		const d = findDurations(s.text)[0];
		return d ? [{ step: i + 1, label: phaseLabel(s.text, d), seconds: d.seconds }] : [];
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
