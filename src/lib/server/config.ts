import path from 'node:path';

function env(name: string, fallback?: string): string {
	const v = process.env[name];
	if (v === undefined || v === '') {
		if (fallback !== undefined) return fallback;
		throw new Error(`Umgebungsvariable ${name} fehlt`);
	}
	return v;
}

const dataDir = path.resolve(env('DATA_DIR', './data'));

export const config = {
	dataDir,
	dbPath: path.join(dataDir, 'rezeptkiste.db'),
	photoDir: path.join(dataDir, 'photos'),
	get appPassword() {
		return env('APP_PASSWORD');
	},
	get sessionSecret() {
		return env('SESSION_SECRET');
	},
	sessionDays: Number(env('SESSION_DAYS', '180')),
	extractor: env('EXTRACTOR', 'gemini'),
	/** leer = Standardmodell des jeweiligen Anbieters */
	extractorModel: process.env.EXTRACTOR_MODEL || undefined,
	get geminiApiKey() {
		return env('GEMINI_API_KEY');
	},
	geminiFallback: env('GEMINI_FALLBACK_MODEL', 'gemini-3.5-flash,gemini-3.5-flash-lite')
		.split(',')
		.map((s) => s.trim())
		.filter((s) => s && s !== '-'),
	/** OpenAI-kompatible API: OpenAI, Azure OpenAI (…/openai/v1) oder lokal, z. B. Ollama (http://host:11434/v1) */
	openaiBaseUrl: env('OPENAI_BASE_URL', 'https://api.openai.com/v1'),
	/** bei lokalen Modellen meist nicht nötig */
	openaiApiKey: process.env.OPENAI_API_KEY || undefined,
	extractorEffort: env('EXTRACTOR_EFFORT', 'high') as 'low' | 'medium' | 'high' | 'xhigh' | 'max'
};
