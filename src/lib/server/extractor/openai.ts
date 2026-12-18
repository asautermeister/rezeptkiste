import { z } from 'zod';
import { ClassifyResultSchema, ExtractionResultSchema, type ClassifyResult } from '#lib/recipe.ts';
import { CLASSIFY_PROMPT, SYSTEM_PROMPT, userPrompt, WEB_PROMPT, webUserPrompt } from './prompt.ts';
import { classifyUserPrompt, type ClassifyItem, type ExtractorHints, type ExtractorImage, type ExtractionOutput, type RecipeExtractor } from './types.ts';

type JsonSchema = Record<string, unknown> & {
	type?: string | string[];
	properties?: Record<string, JsonSchema>;
	items?: JsonSchema;
	anyOf?: JsonSchema[];
};

/**
 * JSON Schema (aus zod) für den „strict“-Modus von Structured Outputs: jedes Objekt mit allen
 * Feldern in `required` und ohne Zusatzfelder; Angaben, die nicht jeder Anbieter kennt, fallen weg.
 */
function toStrictSchema(s: JsonSchema): JsonSchema {
	const out: JsonSchema = {};
	for (const [k, v] of Object.entries(s)) {
		if (k === '$schema' || k === 'minimum' || k === 'maximum') continue;
		if (k === 'properties') {
			out.properties = Object.fromEntries(Object.entries(v as Record<string, JsonSchema>).map(([p, ps]) => [p, toStrictSchema(ps)]));
		} else if (k === 'items') {
			out.items = toStrictSchema(v as JsonSchema);
		} else if (k === 'anyOf') {
			out.anyOf = (v as JsonSchema[]).map(toStrictSchema);
		} else {
			out[k] = v;
		}
	}
	if (out.type === 'object') {
		out.required = Object.keys(out.properties ?? {});
		out.additionalProperties = false;
	}
	return out;
}

const recipeSchema = toStrictSchema(z.toJSONSchema(ExtractionResultSchema) as JsonSchema);
const classifySchema = toStrictSchema(z.toJSONSchema(ClassifyResultSchema) as JsonSchema);

type Content = string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[];

class HttpError extends Error {
	readonly status: number;
	constructor(status: number, body: string) {
		super(`OpenAI-kompatible API ${status}: ${body.slice(0, 300)}`);
		this.status = status;
	}
}

const MAX_OUTPUT_TOKENS = 32_768;
const TIMEOUT_MS = 240_000;
const retryable = (status: number) => status === 429 || status === 500 || status === 502 || status === 503 || status === 504;

/**
 * Rezept-Erkennung über eine OpenAI-kompatible Chat-Completions-API (REST, ohne SDK):
 * OpenAI selbst, Azure OpenAI (…/openai/v1, Modell = Deployment-Name) oder lokal z. B. Ollama.
 */
export class OpenAIExtractor implements RecipeExtractor {
	readonly name = 'openai';

	private readonly baseUrl: string;
	private readonly apiKey: string | undefined;
	private readonly model: string;

	constructor(baseUrl: string, apiKey: string | undefined, model: string) {
		this.baseUrl = baseUrl.replace(/\/+$/, '');
		this.apiKey = apiKey;
		this.model = model;
	}

	async extract(images: ExtractorImage[], hints: ExtractorHints): Promise<ExtractionOutput> {
		const content: Content = [];
		images.forEach((img, i) => {
			content.push({ type: 'text', text: `Bild ${i + 1} von ${images.length}:` });
			content.push({ type: 'image_url', image_url: { url: `data:${img.mime};base64,${img.data.toString('base64')}` } });
		});
		content.push({ type: 'text', text: userPrompt(hints) });
		return this.recipe(SYSTEM_PROMPT, content, `${images.length} Bild(ern)`);
	}

	async extractText(text: string, hints: ExtractorHints): Promise<ExtractionOutput> {
		return this.recipe(`${SYSTEM_PROMPT}\n\n${WEB_PROMPT}`, webUserPrompt(text, hints), `Webseiten-Text (${text.length} Zeichen)`);
	}

	async classify(items: ClassifyItem[]): Promise<ClassifyResult> {
		const a = await this.ask(CLASSIFY_PROMPT, classifyUserPrompt(items), `Einordnung von ${items.length} Rezepten`, 'einordnung', ClassifyResultSchema, classifySchema);
		return a.data;
	}

	private async recipe(system: string, content: Content, what: string): Promise<ExtractionOutput> {
		const a = await this.ask(system, content, what, 'rezepte', ExtractionResultSchema, recipeSchema);
		return { result: a.data, provider: this.name, model: a.model, tokensIn: a.tokensIn, tokensOut: a.tokensOut, raw: a.data };
	}

	private headers(): Record<string, string> {
		const h: Record<string, string> = { 'Content-Type': 'application/json' };
		if (this.apiKey) {
			h.Authorization = `Bearer ${this.apiKey}`;
			// Azure OpenAI erwartet den Schlüssel im Header api-key
			if (/\.azure\.com$/i.test(new URL(this.baseUrl).hostname)) h['api-key'] = this.apiKey;
		}
		return h;
	}

	private async ask<T>(
		system: string,
		content: Content,
		what: string,
		schemaName: string,
		schema: z.ZodType<T>,
		jsonSchema: JsonSchema
	): Promise<{ data: T; model: string; tokensIn?: number; tokensOut?: number }> {
		const body = JSON.stringify({
			model: this.model,
			messages: [
				{ role: 'system', content: system },
				{ role: 'user', content }
			],
			max_completion_tokens: MAX_OUTPUT_TOKENS,
			response_format: { type: 'json_schema', json_schema: { name: schemaName, strict: true, schema: jsonSchema } }
		});

		let res: Response | undefined;
		let raw = '';
		const started = Date.now();
		for (let attempt = 1; attempt <= 2; attempt++) {
			if (attempt > 1) await new Promise((r) => setTimeout(r, 3000));
			console.log(`OpenAI-kompatibel ${this.model}: Anfrage mit ${what}${attempt > 1 ? ' (2. Versuch)' : ''}`);
			res = await fetch(`${this.baseUrl}/chat/completions`, {
				method: 'POST',
				headers: this.headers(),
				body,
				signal: AbortSignal.timeout(TIMEOUT_MS)
			}).catch((err: Error) => {
				if (err.name === 'TimeoutError') throw new Error(`Keine Antwort nach ${TIMEOUT_MS / 1000} s – bitte erneut versuchen.`);
				throw new Error(`${this.baseUrl} ist nicht erreichbar (OPENAI_BASE_URL prüfen): ${err.message}`);
			});
			raw = await res.text();
			if (res.ok || !retryable(res.status)) break;
			console.warn(`OpenAI-kompatibel ${this.model}: HTTP ${res.status}`);
		}
		const secs = ((Date.now() - started) / 1000).toFixed(1);
		if (!res!.ok) {
			if (res!.status === 401 || res!.status === 403) throw new Error('API-Schlüssel ungültig oder ohne Berechtigung (OPENAI_API_KEY prüfen).');
			if (res!.status === 404) throw new Error(`Modell oder Adresse nicht gefunden (EXTRACTOR_MODEL „${this.model}“, OPENAI_BASE_URL prüfen).`);
			if (res!.status === 429) throw new Error('Kontingent bzw. Ratenlimit erreicht – später erneut versuchen.');
			throw new HttpError(res!.status, raw);
		}

		const data = JSON.parse(raw) as {
			model?: string;
			choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[];
			usage?: { prompt_tokens?: number; completion_tokens?: number };
		};
		const choice = data.choices?.[0];
		console.log(
			`OpenAI-kompatibel ${this.model}: ${choice?.finish_reason ?? '?'} nach ${secs} s, ` +
				`Tokens ein ${data.usage?.prompt_tokens ?? '?'} / aus ${data.usage?.completion_tokens ?? '?'}`
		);
		if (choice?.message?.refusal) throw new Error('Die Erkennung wurde vom Modell abgelehnt.');
		if (choice?.finish_reason === 'length') {
			throw new Error('Antwort zu lang und abgeschnitten – bitte erneut versuchen oder weniger Fotos auf einmal.');
		}
		const text = choice?.message?.content ?? '';
		if (!text) throw new Error(`Das Modell lieferte keine Antwort (${choice?.finish_reason ?? 'unbekannt'}).`);

		let json: unknown;
		try {
			json = JSON.parse(text);
		} catch {
			console.warn(`OpenAI-kompatibel ${this.model}: kein gültiges JSON, Anfang: ${text.slice(0, 400)}`);
			throw new Error('Antwort des Modells ist kein gültiges JSON.');
		}
		const parsed = schema.safeParse(json);
		if (!parsed.success) throw new Error(`Antwort passt nicht zum Schema: ${parsed.error.issues[0]?.message}`);

		return {
			data: parsed.data,
			model: data.model ?? this.model,
			tokensIn: data.usage?.prompt_tokens,
			tokensOut: data.usage?.completion_tokens
		};
	}
}
