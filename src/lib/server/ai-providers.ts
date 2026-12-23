import crypto from 'node:crypto';
import { AI_FIELDS, EFFORTS, isAiType, MAX_PROVIDERS, type AiProviderView, type AiType, type Effort } from '#lib/ai-providers.ts';
import { isStored, openSecret, resetSetting, safeMode, saveSetting, sealSecret, setting } from './settings.ts';

/**
 * Die KI-Anbieter in ihrer Reihenfolge: Der erste erkennt, die weiteren springen der Reihe nach ein.
 * Gespeichert als JSON in der Einstellung AI_PROVIDERS, jeder Key darin einzeln verschlüsselt.
 *
 * Solange in der Verwaltung keine Liste gespeichert ist, entsteht sie aus den einzelnen Einstellungen
 * (EXTRACTOR, GEMINI_API_KEY, FALLBACK_BASE_URL …) – aus der Umgebung oder aus der Zeit vor der Liste.
 */
export const LIST_KEY = 'AI_PROVIDERS';

const SINGLE_KEYS = [
	'EXTRACTOR',
	'GEMINI_API_KEY',
	'ANTHROPIC_API_KEY',
	'OPENAI_BASE_URL',
	'OPENAI_API_KEY',
	'EXTRACTOR_MODEL',
	'GEMINI_FALLBACK_MODEL',
	'EXTRACTOR_EFFORT',
	'FALLBACK_BASE_URL',
	'FALLBACK_MODEL',
	'FALLBACK_API_KEY',
	'FALLBACK_TIMEOUT_MIN',
	'FALLBACK_BATCH'
] as const;

interface Entry {
	id: string;
	type: AiType;
	url?: string;
	model?: string;
	effort?: Effort;
	fallbackModels?: string;
	timeoutMin?: number;
	/** Ab Nr. 2: auch für Läufe über viele Rezepte (alle übersetzen, neu einordnen) */
	batch?: boolean;
	/** eigener Key, verschlüsselt */
	key?: string;
	/** sonst: Key aus dieser Einzel-Einstellung (meist Umgebungsvariable) */
	keyFrom?: string;
}

/** Mit entschlüsseltem Key, für die Erkennung */
export interface AiProvider extends Omit<Entry, 'key' | 'keyFrom'> {
	apiKey?: string;
}

const isEffort = (v: unknown): v is Effort => (EFFORTS as readonly unknown[]).includes(v);

function minutes(v: string | undefined): number | undefined {
	const n = Number(v);
	return v && Number.isFinite(n) && n >= 1 ? Math.min(Math.round(n), 120) : undefined;
}

/** Liste aus den Einzel-Einstellungen: der gewählte Anbieter, danach die Ausweich-KI */
function fromSingleSettings(): Entry[] {
	const chosen = setting('EXTRACTOR') ?? 'gemini';
	if (chosen === 'mock') return [{ id: 'haupt', type: 'mock' }];
	const model = setting('EXTRACTOR_MODEL');
	const list: Entry[] = [];
	if (chosen === 'gemini') {
		list.push({ id: 'haupt', type: 'gemini', model, fallbackModels: setting('GEMINI_FALLBACK_MODEL'), keyFrom: 'GEMINI_API_KEY' });
	} else if (chosen === 'claude') {
		const effort = setting('EXTRACTOR_EFFORT');
		list.push({ id: 'haupt', type: 'claude', model, effort: isEffort(effort) ? effort : undefined, keyFrom: 'ANTHROPIC_API_KEY' });
	} else if (chosen === 'openai') {
		const url = setting('OPENAI_BASE_URL');
		// 4 Minuten: so lange wartete der Hauptanbieter schon vor der Liste
		list.push(
			url
				? { id: 'haupt', type: 'eigen', url, model, timeoutMin: 4, keyFrom: 'OPENAI_API_KEY' }
				: { id: 'haupt', type: 'openai', model, keyFrom: 'OPENAI_API_KEY' }
		);
	} else {
		throw new Error(`Unbekannter EXTRACTOR: ${chosen}`);
	}
	const url = setting('FALLBACK_BASE_URL');
	const backup = setting('FALLBACK_MODEL');
	if (url && backup) {
		list.push({
			id: 'ausweich',
			type: 'eigen',
			url,
			model: backup,
			timeoutMin: minutes(setting('FALLBACK_TIMEOUT_MIN')),
			batch: ['1', 'true'].includes(setting('FALLBACK_BATCH') ?? '') || undefined,
			keyFrom: 'FALLBACK_API_KEY'
		});
	}
	return list;
}

function entries(): Entry[] {
	// Nur aus der Verwaltung; isStored() ist im Notfallmodus falsch, dann gilt die Umgebung
	if (isStored(LIST_KEY)) {
		try {
			const list = JSON.parse(setting(LIST_KEY) ?? '[]') as Entry[];
			if (Array.isArray(list)) return list.filter((e) => isAiType(e?.type));
		} catch {
			// unlesbar: unten weiter mit den Einzel-Einstellungen
		}
	}
	return fromSingleSettings();
}

const keyOf = (e: Entry) => (e.key ? openSecret(`${LIST_KEY} (${e.type})`, e.key) : e.keyFrom ? setting(e.keyFrom) : undefined);

/** Alle Anbieter mit Key, der Reihe nach */
export function aiProviders(): AiProvider[] {
	return entries().map((e) => {
		const { key: _key, keyFrom: _from, ...rest } = e;
		return { ...rest, apiKey: keyOf(e) };
	});
}

const sourceView = (name: string): AiProviderView['key'] =>
	setting(name) === undefined ? null : isStored(name) ? { from: 'gespeichert' } : { from: 'umgebung', name };

function view(e: Entry): AiProviderView {
	return {
		id: e.id,
		type: e.type,
		url: e.url ?? '',
		model: e.model ?? '',
		effort: e.effort ?? 'high',
		fallbackModels: e.fallbackModels ?? '',
		timeoutMin: e.timeoutMin ? String(e.timeoutMin) : '',
		batch: !!e.batch,
		key: e.key ? (keyOf(e) ? { from: 'gespeichert' } : null) : e.keyFrom ? sourceView(e.keyFrom) : null
	};
}

/** Einzel-Einstellung, aus der ein neuer Eintrag dieser Art seinen Key nimmt – nie die eines anderen Anbieters */
function defaultKey(type: AiType): string | undefined {
	if (type === 'gemini') return 'GEMINI_API_KEY';
	if (type === 'claude') return 'ANTHROPIC_API_KEY';
	// nur, wenn der Key wirklich zu OpenAI gehört und nicht zu einer eigenen Adresse
	if (type === 'openai' && !setting('OPENAI_BASE_URL')) return 'OPENAI_API_KEY';
	return undefined;
}

/** Für die Verwaltung – ohne Keys */
export function aiProvidersView() {
	let list: Entry[] = [];
	try {
		list = entries();
	} catch {
		// unbekannter EXTRACTOR in der Umgebung: leere Liste zeigen, die Erkennung meldet den Fehler
	}
	return {
		list: list.map(view),
		spare: Object.fromEntries(
			(['gemini', 'claude', 'openai'] as const).flatMap((t) => {
				const name = defaultKey(t);
				return name ? [[t, sourceView(name)]] : [];
			})
		) as Partial<Record<AiType, AiProviderView['key']>>,
		stored: isStored(LIST_KEY) || SINGLE_KEYS.some(isStored),
		envSet: SINGLE_KEYS.some((k) => !!process.env[k])
	};
}

const LABEL: Record<AiType, string> = {
	gemini: 'Google Gemini',
	claude: 'Anthropic Claude',
	openai: 'OpenAI',
	eigen: 'Eigenes Modell',
	mock: 'Demo'
};

/** Formular der Verwaltung prüfen und speichern. */
export function saveAiProviders(form: FormData): { error: string } | { changed: boolean } {
	// Sonst überschriebe die Liste aus der Umgebung die gespeicherte samt Keys
	if (safeMode()) return { error: 'Im Notfallmodus lassen sich die KI-Anbieter nicht ändern.' };
	const ids = String(form.get('ai_order') ?? '').split(',').filter(Boolean);
	if (ids.length > MAX_PROVIDERS) return { error: `Höchstens ${MAX_PROVIDERS} KI-Anbieter.` };
	if (new Set(ids).size !== ids.length || !ids.every((id) => /^[a-z0-9]{1,16}$/.test(id))) return { error: 'Ungültige Eingabe.' };

	let before: Entry[] = [];
	try {
		before = entries();
	} catch {
		// unbekannter EXTRACTOR: wird durch die neue Liste ersetzt
	}
	const next: Entry[] = [];
	for (const [i, id] of ids.entries()) {
		const get = (name: string) => String(form.get(`ai_${id}_${name}`) ?? '').trim();
		const type = get('type');
		if (!isAiType(type)) return { error: 'Ungültige Eingabe.' };
		const bad = (text: string) => ({ error: `${i + 1}. ${LABEL[type]}: ${text}` });
		// Bei geänderter Art gehört der alte Key zu einem anderen Anbieter und darf nicht mitgehen
		const old = before.find((e) => e.id === id && e.type === type);
		const e: Entry = { id: old ? id : crypto.randomBytes(6).toString('hex'), type };

		for (const name of ['url', 'model', 'effort', 'fallbackModels', 'timeoutMin', 'key']) {
			if (get(name).length > 500) return bad('Eingabe zu lang.');
		}
		const fields = AI_FIELDS[type];
		if (fields.includes('model') && get('model')) e.model = get('model');
		if (fields.includes('fallbackModels') && get('fallbackModels')) e.fallbackModels = get('fallbackModels');
		if (fields.includes('effort')) {
			const v = get('effort') || 'high';
			if (!isEffort(v)) return { error: 'Ungültige Eingabe.' };
			if (v !== 'high') e.effort = v;
		}
		if (fields.includes('url')) {
			if (!get('url')) return bad('bitte die API-Adresse angeben.');
			try {
				const u = new URL(get('url'));
				if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error();
			} catch {
				return bad('bitte eine vollständige Adresse mit http:// oder https:// angeben.');
			}
			e.url = get('url');
		}
		if (fields.includes('timeoutMin') && get('timeoutMin')) {
			if (!/^\d{1,3}$/.test(get('timeoutMin')) || Number(get('timeoutMin')) < 1 || Number(get('timeoutMin')) > 120) {
				return bad('Wartezeit bitte als Zahl von 1 bis 120 angeben.');
			}
			e.timeoutMin = Number(get('timeoutMin'));
		}
		if ((type === 'openai' || type === 'eigen') && !e.model) return bad('bitte ein Modell angeben.');

		if (type !== 'mock' && form.get(`ai_${id}_batch`)) e.batch = true;
		if (type !== 'mock') {
			if (get('key')) e.key = sealSecret(get('key'));
			else if (type === 'eigen' && form.get(`ai_${id}_clear`)) {
				// Key entfernt
			} else if (old?.key) e.key = old.key;
			else e.keyFrom = old?.keyFrom ?? defaultKey(type);
			// Allein darf ein Anbieter ohne Key stehen (frische Installation), als einer von mehreren nicht
			if (type !== 'eigen' && ids.length > 1 && !keyOf(e)) return bad('bitte einen API-Key eintragen.');
		}
		next.push(e);
	}
	if (next.length > 1 && next.some((e) => e.type === 'mock')) return { error: '„Demo“ geht nur allein, ohne weitere KI-Anbieter.' };

	// Nur vergleichen, was zählt: Die Kennung neuer Einträge und undefined-Felder nicht
	const plain = (l: Entry[]) => JSON.stringify(l.map((e) => [view({ ...e, id: '' }), e.key, e.keyFrom]));
	if (plain(next) === plain(before)) return { changed: false };

	saveSetting(LIST_KEY, JSON.stringify(next));
	// Früher einzeln gespeicherte Keys entfernen, die ein gelöschter oder ersetzter Eintrag benutzt hat
	for (const name of new Set(before.map((e) => e.keyFrom))) {
		if (name && isStored(name) && !next.some((e) => e.keyFrom === name)) resetSetting(name);
	}
	return { changed: true };
}

/** Alles aus der Verwaltung verwerfen, auch die Einzel-Einstellungen – dann gilt die Umgebung. */
export function resetAiProviders() {
	for (const k of [LIST_KEY, ...SINGLE_KEYS]) resetSetting(k);
}
