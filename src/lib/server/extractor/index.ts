import { DEFAULT_TIMEOUT_MIN } from '#lib/ai-providers.ts';
import { aiProviders, type AiProvider } from '../ai-providers.ts';
import { ChainExtractor } from './chain.ts';
import { ClaudeExtractor } from './claude.ts';
import { GeminiExtractor } from './gemini.ts';
import { MockExtractor } from './mock.ts';
import { OpenAIExtractor } from './openai.ts';
import type { RecipeExtractor } from './types.ts';

const DEFAULT_MODEL = { claude: 'claude-opus-5-5', gemini: 'gemini-3.6-flash' };
const GEMINI_FALLBACK = 'gemini-3.5-flash,gemini-3.5-flash-lite';
const OPENAI_URL = 'https://api.openai.com/v1';

const LABEL = { claude: 'Claude', gemini: 'Gemini', openai: 'OpenAI', eigen: 'Eigenes Modell', mock: 'Beispiel (ohne KI)' };

const geminiFallback = (p: AiProvider) =>
	(p.fallbackModels ?? GEMINI_FALLBACK)
		.split(',')
		.map((x) => x.trim())
		.filter((x) => x && x !== '-');

const modelOf = (p: AiProvider) => p.model ?? (p.type === 'claude' || p.type === 'gemini' ? DEFAULT_MODEL[p.type] : null);

/** Anbieter und Modelle der Reihe nach für „Über diese Installation“ – ohne Schlüssel. */
export function extractorInfo() {
	let list: AiProvider[] = [];
	try {
		list = aiProviders();
	} catch {
		// unbekannter EXTRACTOR: Die Erkennung selbst meldet den Fehler
	}
	return list.map((p) => {
		let detail: string | null = null;
		if (p.type === 'gemini' && geminiFallback(p).length) detail = `Ausweichmodelle: ${geminiFallback(p).join(', ')}`;
		if (p.type === 'eigen' && p.url && URL.canParse(p.url)) detail = `über ${new URL(p.url).host}`;
		return { label: LABEL[p.type], model: modelOf(p), detail };
	});
}

function build(p: AiProvider): RecipeExtractor {
	const where = 'in der Verwaltung unter „Rezept-Erkennung“ eintragen';
	switch (p.type) {
		case 'claude':
			if (!p.apiKey) throw new Error(`Kein Anthropic-API-Key – ${where}.`);
			return new ClaudeExtractor(p.apiKey, p.model ?? DEFAULT_MODEL.claude, p.effort ?? 'high');
		case 'gemini':
			if (!p.apiKey) throw new Error(`Kein Gemini-API-Key – ${where}.`);
			return new GeminiExtractor(p.apiKey, p.model ?? DEFAULT_MODEL.gemini, geminiFallback(p));
		case 'openai':
			if (!p.model) throw new Error(`Für OpenAI bitte ein Modell ${where} (oder EXTRACTOR_MODEL setzen).`);
			return new OpenAIExtractor(OPENAI_URL, p.apiKey, p.model);
		case 'eigen':
			if (!p.model || !p.url) throw new Error(`Für das eigene Modell bitte Adresse und Modell ${where} (oder EXTRACTOR_MODEL setzen).`);
			return new OpenAIExtractor(p.url, p.apiKey, p.model, (p.timeoutMin ?? DEFAULT_TIMEOUT_MIN) * 60_000);
		case 'mock':
			return new MockExtractor();
	}
}

let built = '';
let chain: RecipeExtractor | undefined;
let batch: RecipeExtractor | undefined;

/** Nach einer Änderung in der Verwaltung neu aufbauen */
function current() {
	const list = aiProviders();
	const sig = JSON.stringify(list);
	if (!chain || !batch || sig !== built) {
		chain = batch = undefined;
		if (!list.length) throw new Error('Keine KI eingerichtet – in der Verwaltung unter „Rezept-Erkennung“ hinzufügen.');
		const first = build(list[0]);
		const rest = list.slice(1).flatMap((p) => {
			try {
				return [{ ai: build(p), batch: !!p.batch }];
			} catch (err) {
				// z. B. Key nach einem neuen SESSION_SECRET nicht mehr lesbar: die übrigen bleiben nutzbar
				console.warn(`Ausweich-KI ${LABEL[p.type]} übersprungen: ${err instanceof Error ? err.message : err}`);
				return [];
			}
		});
		const withRest = (l: typeof rest) => (l.length ? new ChainExtractor([first, ...l.map((x) => x.ai)]) : first);
		chain = withRest(rest);
		batch = withRest(rest.filter((x) => x.batch));
		built = sig;
	}
	return { chain, batch };
}

/**
 * Erkennung nach den aktuellen Einstellungen: der erste Anbieter, bei Ausfall die weiteren. Für einzelne
 * Rezepte – Läufe über viele nehmen batchExtractor().
 */
export const extractor = (): RecipeExtractor => current().chain;

/**
 * Für Läufe über viele Rezepte: der erste Anbieter und nur die weiteren, die dafür freigegeben sind,
 * sonst blockiert ein langsames Modell stundenlang alles andere.
 */
export const batchExtractor = (): RecipeExtractor => current().batch;

export type { RecipeExtractor } from './types.ts';
