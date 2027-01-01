import { z } from 'zod';
import { ClassifyResultSchema, ExtractionResultSchema, TimesResultSchema, TranslateResultSchema, type TimesResult, type ClassifyResult } from '#lib/recipe.ts';
import { CLASSIFY_PROMPT, TIMES_PROMPT, TRANSLATE_PROMPT, describeVorlagen, isPdfInput, SYSTEM_PROMPT, userPrompt, vorlageLabel, WEB_PROMPT, webUserPrompt } from './prompt.ts';
import { post } from './post.ts';
import { classifyUserPrompt, timesUserPrompt, translateUserPrompt, UnavailableError, type TimesItem, type TranslateInput, type TranslateOutput, type ClassifyItem, type ExtractorHints, type ExtractorImage, type ExtractionOutput, type RecipeExtractor } from './types.ts';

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
const timesSchema = toStrictSchema(z.toJSONSchema(TimesResultSchema) as JsonSchema);
const translateSchema = toStrictSchema(z.toJSONSchema(TranslateResultSchema) as JsonSchema);

type Content =
	| string
	| (
			| { type: 'text'; text: string }
			| { type: 'image_url'; image_url: { url: string } }
			| { type: 'file'; file: { filename: string; file_data: string } }
	  )[];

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
	private readonly timeoutMs: number;

	constructor(baseUrl: string, apiKey: string | undefined, model: string, timeoutMs = TIMEOUT_MS) {
		this.baseUrl = baseUrl.replace(/\/+$/, '');
		this.apiKey = apiKey;
		this.model = model;
		this.timeoutMs = timeoutMs;
	}

	async extract(images: ExtractorImage[], hints: ExtractorHints): Promise<ExtractionOutput> {
		const content: Content = [];
		images.forEach((img, i) => {
			const url = `data:${img.mime};base64,${img.data.toString('base64')}`;
			content.push({ type: 'text', text: `${vorlageLabel(img)} ${i + 1} von ${images.length}:` });
			if (isPdfInput(img)) {
				// PDFs gehen als Datei-Block, nicht als Bild (image_url nimmt nur Bilder an)
				content.push({ type: 'file', file: { filename: `vorlage-${i + 1}.pdf`, file_data: url } });
			} else {
				content.push({ type: 'image_url', image_url: { url } });
			}
		});
		content.push({ type: 'text', text: userPrompt(hints, images) });
		const pdfs = images.filter(isPdfInput).length;
		const what = describeVorlagen(images);
		try {
			return await this.recipe(SYSTEM_PROMPT, content, what);
		} catch (err) {
			// Viele kompatible Anbieter (z. B. Ollama, LM Studio) kennen keine Datei-Blöcke
			if (pdfs && err instanceof HttpError && err.status >= 400 && err.status < 500) {
				console.warn(err.message);
				throw new Error(
					`Dieser Anbieter bzw. dieses Modell kann keine PDFs lesen (HTTP ${err.status}). Bitte die Seiten als Foto hochladen oder ein Modell mit PDF-Unterstützung wählen.`
				);
			}
			throw err;
		}
	}

	async extractText(text: string, hints: ExtractorHints): Promise<ExtractionOutput> {
		return this.recipe(`${SYSTEM_PROMPT}\n\n${WEB_PROMPT}`, webUserPrompt(text, hints), `Webseiten-Text (${text.length} Zeichen)`);
	}

	async classify(items: ClassifyItem[]): Promise<ClassifyResult> {
		const a = await this.ask(CLASSIFY_PROMPT, classifyUserPrompt(items), `Einordnung von ${items.length} Rezepten`, 'einordnung', ClassifyResultSchema, classifySchema);
		return a.data;
	}

	async estimateTimes(items: TimesItem[]): Promise<TimesResult> {
		const a = await this.ask(TIMES_PROMPT, timesUserPrompt(items), `Zeiten von ${items.length} Rezepten`, 'zeiten', TimesResultSchema, timesSchema);
		return a.data;
	}

	async translate(content: TranslateInput, from: string, to: string): Promise<TranslateOutput> {
		const a = await this.ask(
			TRANSLATE_PROMPT,
			translateUserPrompt(content, from, to),
			`Übersetzung ${from} → ${to}`,
			'uebersetzung',
			TranslateResultSchema,
			translateSchema
		);
		return { result: a.data, model: a.model };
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

		let res: Awaited<ReturnType<typeof post>> | undefined;
		const started = Date.now();
		for (let attempt = 1; attempt <= 2; attempt++) {
			if (attempt > 1) await new Promise((r) => setTimeout(r, 3000));
			console.log(`OpenAI-kompatibel ${this.model}: Anfrage mit ${what}${attempt > 1 ? ' (2. Versuch)' : ''}`);
			res = await post(`${this.baseUrl}/chat/completions`, this.headers(), body, this.timeoutMs).catch((err: Error) => {
				if (err.name === 'TimeoutError') throw new UnavailableError(`Keine Antwort nach ${this.timeoutMs / 1000} s – bitte erneut versuchen.`);
				throw new UnavailableError(`${this.baseUrl} ist nicht erreichbar (Adresse prüfen): ${err.message}`);
			});
			if (res.ok || !retryable(res.status)) break;
			console.warn(`OpenAI-kompatibel ${this.model}: HTTP ${res.status}`);
		}
		const raw = res!.raw;
		const secs = ((Date.now() - started) / 1000).toFixed(1);
		if (!res!.ok) {
			if (res!.status === 401 || res!.status === 403) throw new Error(`API-Schlüssel ungültig oder ohne Berechtigung (API-Key prüfen).`);
			if (res!.status === 404) throw new Error(`Modell oder Adresse nicht gefunden (Modell „${this.model}“, Adresse ${this.baseUrl}).`);
			if (res!.status === 429) throw new UnavailableError('Kontingent bzw. Ratenlimit erreicht – später erneut versuchen.');
			if (retryable(res!.status)) throw new UnavailableError(`OpenAI-kompatible API überlastet (HTTP ${res!.status}) – später erneut versuchen.`);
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
