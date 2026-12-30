/**
 * Sprachen, in denen Rezepte gespeichert werden können. Das Original bleibt immer erhalten; für jede
 * weitere eingestellte Sprache legt die KI im Hintergrund eine Übersetzung an.
 * label: Name in der Sprache selbst; de/en: Name in der Oberfläche. Im Code kommt eine neue Sprache nur hier dazu.
 */
export const LANGUAGES = [
	{ code: 'de', label: 'Deutsch', de: 'Deutsch', en: 'German' },
	{ code: 'en', label: 'English', de: 'Englisch', en: 'English' },
	{ code: 'fr', label: 'Français', de: 'Französisch', en: 'French' },
	{ code: 'it', label: 'Italiano', de: 'Italienisch', en: 'Italian' },
	{ code: 'es', label: 'Español', de: 'Spanisch', en: 'Spanish' },
	{ code: 'nl', label: 'Nederlands', de: 'Niederländisch', en: 'Dutch' },
	{ code: 'hr', label: 'Hrvatski / Bosanski / Srpski', de: 'Kroatisch/Bosnisch/Serbisch', en: 'Croatian/Bosnian/Serbian' },
	{ code: 'tr', label: 'Türkçe', de: 'Türkisch', en: 'Turkish' },
	{ code: 'sq', label: 'Shqip', de: 'Albanisch', en: 'Albanian' }
] as const;

export type LangCode = (typeof LANGUAGES)[number]['code'];

// Standard nur Deutsch: Übersetzungen kosten KI-Anfragen, also nur, wer sie einschaltet
export const DEFAULT_LANGUAGES: LangCode[] = ['de'];

const CODES = new Set<string>(LANGUAGES.map((l) => l.code));

export const isLang = (v: unknown): v is LangCode => typeof v === 'string' && CODES.has(v);

/**
 * Sprachcode der KI („de“, „de-AT“, „German“?) auf die Liste abbilden. Bosnisch und Serbisch gehören zu
 * Kroatisch/Bosnisch/Serbisch. null = nicht in der Liste.
 */
export function normalizeLang(v: string | null | undefined): LangCode | null {
	const c = (v ?? '').trim().toLowerCase().slice(0, 2);
	const mapped = c === 'bs' || c === 'sr' ? 'hr' : c;
	return isLang(mapped) ? mapped : null;
}

/**
 * Sprache eines importierten Rezepts, wie die KI sie nennt. Auch Sprachen außerhalb der Liste bleiben
 * erhalten („pl“, „pt-BR“ → „pt“), damit das Original seine Sprache behält.
 */
export function sourceLang(v: string | null | undefined): string {
	const c = (v ?? '').trim();
	const code = /^([a-z]{2,3})(?:[-_]|$)/i.exec(c)?.[1];
	if (!code) return normalizeLang(c) ?? (c || 'de');
	const short = new Intl.Locale(code).language; // „eng“ → „en“
	return (short.length === 2 ? normalizeLang(short) : null) ?? short;
}

/** „de,en“ → ['de', 'en']; Unbekanntes fällt weg, leer → Standard. */
export function parseLanguages(v: string | null | undefined): LangCode[] {
	const list = [...new Set((v ?? '').split(',').map((x) => x.trim().toLowerCase()))].filter(isLang);
	return list.length ? list : [...DEFAULT_LANGUAGES];
}

/** Name einer Sprache außerhalb der Liste, z. B. „pl“ → „Polnisch“; was kein Sprachcode ist, bleibt, wie es ist */
export function intlName(code: string, inLang: string): string {
	try {
		return new Intl.DisplayNames([inLang], { type: 'language' }).of(code) ?? code;
	} catch {
		return code;
	}
}

/** Name der Sprache in ihr selbst („English“) – für die Auswahl. Unbekannte Codes bleiben, wie sie sind. */
export const langLabel = (code: string) => LANGUAGES.find((l) => l.code === code)?.label ?? intlName(code, code).replace(/^./, (c) => c.toUpperCase());

/** Name in der Sprache der Oberfläche („Englisch“ bzw. „English“) – für Texte wie „übersetzt aus …“. */
export const langName = (code: string, ui: 'de' | 'en') => LANGUAGES.find((l) => l.code === code)?.[ui] ?? intlName(code, ui);

/** Einheiten und Zahlen gibt es auf Deutsch und Englisch; alle anderen Sprachen bekommen die englischen. */
export const unitLang = (code: string): 'de' | 'en' => (code === 'de' ? 'de' : 'en');
