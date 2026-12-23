/** KI-Anbieter für die Rezept-Erkennung: Arten und Felder, gemeinsam für Oberfläche und Server. */

export const AI_TYPES = ['gemini', 'claude', 'openai', 'eigen', 'mock'] as const;
export type AiType = (typeof AI_TYPES)[number];
export const isAiType = (v: unknown): v is AiType => (AI_TYPES as readonly unknown[]).includes(v);

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof EFFORTS)[number];

export const MAX_PROVIDERS = 8;
/** So lange wartet die App auf ein eigenes Modell, wenn nichts angegeben ist (Minuten) */
export const DEFAULT_TIMEOUT_MIN = 15;

/** Felder, die eine Art außer dem API-Key hat; alles andere wird beim Speichern verworfen */
export const AI_FIELDS: Record<AiType, readonly ('url' | 'model' | 'effort' | 'fallbackModels' | 'timeoutMin')[]> = {
	gemini: ['model', 'fallbackModels'],
	claude: ['model', 'effort'],
	openai: ['model'],
	eigen: ['url', 'model', 'timeoutMin'],
	mock: []
};

/** Ein Anbieter, wie ihn der Browser sieht – der Key selbst verlässt den Server nie. */
export interface AiProviderView {
	id: string;
	type: AiType;
	url: string;
	model: string;
	effort: string;
	fallbackModels: string;
	timeoutMin: string;
	/** Ab Nr. 2: auch für Läufe über viele Rezepte */
	batch: boolean;
	/** Woher der Key kommt: hier gespeichert, Name der Umgebungsvariable oder keiner */
	key: { from: 'gespeichert' } | { from: 'umgebung'; name: string } | null;
}
