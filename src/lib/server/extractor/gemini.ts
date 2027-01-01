import { z } from 'zod';
import { ClassifyResultSchema, ExtractionResultSchema, TimesResultSchema, TranslateResultSchema, type TimesResult, type ClassifyResult } from '#lib/recipe.ts';
import { CLASSIFY_PROMPT, TIMES_PROMPT, TRANSLATE_PROMPT, describeVorlagen, SYSTEM_PROMPT, userPrompt, vorlageLabel, WEB_PROMPT, webUserPrompt } from './prompt.ts';
import { classifyUserPrompt, timesUserPrompt, translateUserPrompt, UnavailableError, type TimesItem, type TranslateInput, type TranslateOutput, type ClassifyItem, type ExtractorHints, type ExtractorImage, type ExtractionOutput, type RecipeExtractor } from './types.ts';

const ENDPOINT = process.env.GEMINI_ENDPOINT || 'https://generativelanguage.googleapis.com/v1beta/models/';

type JsonSchema = {
	type?: string | string[];
	anyOf?: JsonSchema[];
	properties?: Record<string, JsonSchema>;
	items?: JsonSchema;
	required?: string[];
	enum?: unknown[];
	description?: string;
};

/** JSON Schema (aus zod) -> OpenAPI-Teilmenge, die Geminis responseSchema versteht. */
function toGeminiSchema(s: JsonSchema): Record<string, unknown> {
	if (s.anyOf) {
		const nonNull = s.anyOf.filter((x) => x.type !== 'null');
		const nullable = nonNull.length < s.anyOf.length;
		const inner = toGeminiSchema({ ...nonNull[0], description: s.description ?? nonNull[0].description });
		return nullable ? { ...inner, nullable: true } : inner;
	}
	if (Array.isArray(s.type)) {
		// z. B. ["number", "null"]
		const types = s.type.filter((t) => t !== 'null');
		const inner = toGeminiSchema({ ...s, type: types[0] });
		return types.length < s.type.length ? { ...inner, nullable: true } : inner;
	}
	const out: Record<string, unknown> = {};
	if (s.description) out.description = s.description;
	if (s.enum) {
		out.type = 'STRING';
		out.enum = s.enum.filter((v) => v !== null).map(String);
		if (s.enum.includes(null)) out.nullable = true;
		return out;
	}
	switch (s.type) {
		case 'object':
			out.type = 'OBJECT';
			out.properties = Object.fromEntries(Object.entries(s.properties ?? {}).map(([k, v]) => [k, toGeminiSchema(v)]));
			out.required = s.required ?? Object.keys(s.properties ?? {});
			out.propertyOrdering = Object.keys(s.properties ?? {});
			break;
		case 'array':
			out.type = 'ARRAY';
			out.items = toGeminiSchema(s.items ?? {});
			break;
		case 'number':
			out.type = 'NUMBER';
			break;
		case 'integer':
			out.type = 'INTEGER';
			break;
		case 'boolean':
			out.type = 'BOOLEAN';
			break;
		default:
			out.type = 'STRING';
	}
	return out;
}

export const geminiResponseSchema = toGeminiSchema(z.toJSONSchema(ExtractionResultSchema) as JsonSchema);
const geminiClassifySchema = toGeminiSchema(z.toJSONSchema(ClassifyResultSchema) as JsonSchema);
const geminiTimesSchema = toGeminiSchema(z.toJSONSchema(TimesResultSchema) as JsonSchema);
const geminiTranslateSchema = toGeminiSchema(z.toJSONSchema(TranslateResultSchema) as JsonSchema);

interface Answer<T> {
	data: T;
	model: string;
	tokensIn?: number;
	tokensOut?: number;
}

class GeminiError extends Error {
	readonly status: number;
	constructor(status: number, body: string) {
		super(`Gemini ${status}: ${body.slice(0, 300)}`);
		this.status = status;
	}
}

/** Reicht für mehrere Rezepte pro Seite; eine Endlosschleife endet damit früh mit MAX_TOKENS. */
const MAX_OUTPUT_TOKENS = 32_768; // inkl. "Denk"-Tokens der Thinking-Modelle
const TIMEOUT_MS = 240_000;

const overloaded = (status: number) => status === 500 || status === 503 || status === 504;
/** Kontingent bzw. Ratenlimit – gilt pro Modell, ein anderes Modell kann noch frei sein. */
const quota = (status: number) => status === 429;

const unreachable = (err: Error): never => {
	if (err.name === 'TimeoutError') throw new UnavailableError(`Gemini: keine Antwort nach ${TIMEOUT_MS / 1000} s – bitte erneut versuchen.`);
	throw new UnavailableError(`Gemini ist nicht erreichbar: ${err.message}`);
};

/**
 * Rezept-Erkennung über die Gemini API (REST, ohne SDK).
 * Bei Überlastung (503) einmal wiederholen, dann die Fallback-Modelle der Reihe nach.
 */
export class GeminiExtractor implements RecipeExtractor {
	readonly name = 'gemini';

	private apiKey: string;
	private model: string;
	private fallback: string[];

	constructor(apiKey: string, model: string, fallback: string[]) {
		this.apiKey = apiKey;
		this.model = model;
		this.fallback = fallback;
	}

	async extract(images: ExtractorImage[], hints: ExtractorHints): Promise<ExtractionOutput> {
		const parts: unknown[] = [];
		images.forEach((img, i) => {
			parts.push({ text: `${vorlageLabel(img)} ${i + 1} von ${images.length}:` });
			// Gemini liest PDFs direkt (Text und gescannte Seiten), genauso als inlineData
			parts.push({ inlineData: { mimeType: img.mime, data: img.data.toString('base64') } });
		});
		parts.push({ text: userPrompt(hints, images) });
		return this.recipe(SYSTEM_PROMPT, parts, describeVorlagen(images));
	}

	async extractText(text: string, hints: ExtractorHints): Promise<ExtractionOutput> {
		const parts = [{ text: webUserPrompt(text, hints) }];
		return this.recipe(`${SYSTEM_PROMPT}\n\n${WEB_PROMPT}`, parts, `Webseiten-Text (${text.length} Zeichen)`);
	}

	async classify(items: ClassifyItem[]): Promise<ClassifyResult> {
		const a = await this.withFallback(
			CLASSIFY_PROMPT,
			[{ text: classifyUserPrompt(items) }],
			`Einordnung von ${items.length} Rezepten`,
			ClassifyResultSchema,
			geminiClassifySchema
		);
		return a.data;
	}

	async estimateTimes(items: TimesItem[]): Promise<TimesResult> {
		const a = await this.withFallback(TIMES_PROMPT, [{ text: timesUserPrompt(items) }], `Zeiten von ${items.length} Rezepten`, TimesResultSchema, geminiTimesSchema);
		return a.data;
	}

	async translate(content: TranslateInput, from: string, to: string): Promise<TranslateOutput> {
		const a = await this.withFallback(
			TRANSLATE_PROMPT,
			[{ text: translateUserPrompt(content, from, to) }],
			`Übersetzung ${from} → ${to}`,
			TranslateResultSchema,
			geminiTranslateSchema
		);
		return { result: a.data, model: a.model };
	}

	private async recipe(system: string, parts: unknown[], what: string): Promise<ExtractionOutput> {
		const a = await this.withFallback(system, parts, what, ExtractionResultSchema, geminiResponseSchema);
		return { result: a.data, provider: this.name, model: a.model, tokensIn: a.tokensIn, tokensOut: a.tokensOut, raw: a.data };
	}

	private async withFallback<T>(
		system: string,
		parts: unknown[],
		what: string,
		schema: z.ZodType<T>,
		responseSchema: Record<string, unknown>
	): Promise<Answer<T>> {
		const models = [this.model, this.model, ...this.fallback.filter((m) => m !== this.model)];
		const exhausted = new Set<string>();
		let lastError: unknown;
		for (const [i, model] of models.entries()) {
			// Kontingent aufgebraucht: dasselbe Modell nicht noch einmal fragen
			if (exhausted.has(model)) continue;
			if (i > 0) await new Promise((r) => setTimeout(r, 3000));
			try {
				return await this.ask(model, system, parts, what, schema, responseSchema);
			} catch (err) {
				lastError = err;
				if (err instanceof GeminiError && quota(err.status)) {
					exhausted.add(model);
					console.warn(`Gemini ${model}: Kontingent aufgebraucht, versuche nächstes Modell`);
					continue;
				}
				if (!(err instanceof GeminiError && overloaded(err.status))) throw err;
				console.warn(`Gemini ${model} überlastet, versuche nächstes Modell`);
			}
		}
		if (lastError instanceof GeminiError && quota(lastError.status)) {
			throw new UnavailableError('Gemini-Kontingent aufgebraucht – später erneut versuchen.');
		}
		throw new UnavailableError(`Gemini ist überlastet (HTTP ${(lastError as GeminiError).status}) – später erneut versuchen.`);
	}

	private async ask<T>(
		model: string,
		system: string,
		parts: unknown[],
		what: string,
		schema: z.ZodType<T>,
		responseSchema: Record<string, unknown>
	): Promise<Answer<T>> {
		const started = Date.now();
		console.log(`Gemini ${model}: Anfrage mit ${what}`);

		const res = await fetch(`${ENDPOINT}${model}:generateContent`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
			body: JSON.stringify({
				systemInstruction: { parts: [{ text: system }] },
				contents: [{ role: 'user', parts }],
				generationConfig: {
					// Keine temperature setzen: Gemini 3 kann unter 1.0 in Wiederholungsschleifen geraten,
					// gerade bei langen strukturierten Antworten.
					maxOutputTokens: MAX_OUTPUT_TOKENS,
					responseMimeType: 'application/json',
					responseSchema
				}
			}),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		}).catch(unreachable);
		const raw = await res.text().catch(unreachable);
		const secs = ((Date.now() - started) / 1000).toFixed(1);
		if (!res.ok) {
			console.warn(`Gemini ${model}: HTTP ${res.status} nach ${secs} s`);
			throw new GeminiError(res.status, raw);
		}
		const data = JSON.parse(raw) as {
			candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[];
			usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
			modelVersion?: string;
		};
		const cand = data.candidates?.[0];
		const text = cand?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
		console.log(
			`Gemini ${model}: ${cand?.finishReason ?? '?'} nach ${secs} s, ` +
				`Tokens ein ${data.usageMetadata?.promptTokenCount ?? '?'} / aus ${data.usageMetadata?.candidatesTokenCount ?? '?'}` +
				` / Denken ${data.usageMetadata?.thoughtsTokenCount ?? 0}`
		);
		if (!text) throw new Error(`Gemini lieferte keine Antwort (${cand?.finishReason ?? 'unbekannt'}).`);
		if (cand?.finishReason === 'MAX_TOKENS') {
			console.warn(`Gemini ${model}: abgeschnitten, Anfang: ${text.slice(0, 400)} … Ende: ${text.slice(-400)}`);
			throw new Error('Antwort zu lang und abgeschnitten – bitte erneut versuchen oder weniger Fotos auf einmal.');
		}

		let json: unknown;
		try {
			json = JSON.parse(text);
		} catch {
			console.warn(`Gemini ${model}: kein gültiges JSON, Anfang: ${text.slice(0, 400)}`);
			throw new Error('Gemini-Antwort ist kein gültiges JSON.');
		}
		const parsed = schema.safeParse(json);
		if (!parsed.success) throw new Error(`Gemini-Antwort passt nicht zum Schema: ${parsed.error.issues[0]?.message}`);

		return {
			data: parsed.data,
			model: data.modelVersion ?? model,
			tokensIn: data.usageMetadata?.promptTokenCount,
			tokensOut: data.usageMetadata?.candidatesTokenCount
		};
	}
}
