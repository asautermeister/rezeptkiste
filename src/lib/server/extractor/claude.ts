import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { ClassifyResultSchema, ExtractionResultSchema, TimesResultSchema, TranslateResultSchema, type TimesResult, type ClassifyResult, type ExtractionResult } from '#lib/recipe.ts';
import { CLASSIFY_PROMPT, TIMES_PROMPT, TRANSLATE_PROMPT, SYSTEM_PROMPT, userPrompt, vorlageLabel, WEB_PROMPT, webUserPrompt } from './prompt.ts';
import { classifyUserPrompt, timesUserPrompt, translateUserPrompt, UnavailableError, type TimesItem, type TranslateInput, type TranslateOutput, type ClassifyItem, type ExtractorHints, type ExtractorImage, type ExtractionOutput, type RecipeExtractor } from './types.ts';

/** Fehlerarten, die mitten im Stream kommen – dann ohne HTTP-Status. */
const STREAM_UNAVAILABLE = ['overloaded_error', 'api_error', 'rate_limit_error', 'timeout_error', 'billing_error'];

/** Guthaben, Ratenlimit, Überlastung und Verbindungsfehler als UnavailableError – dann kann die Ausweich-KI helfen. */
const unavailable = (err: unknown): never => {
	if (err instanceof Anthropic.APIConnectionError) throw new UnavailableError(`Claude ist nicht erreichbar: ${err.message}`);
	if (err instanceof Anthropic.APIError && err.status === undefined && err.type && STREAM_UNAVAILABLE.includes(err.type)) {
		throw new UnavailableError(`Claude hat die Antwort abgebrochen (${err.type}) – später erneut versuchen.`);
	}
	// Verbindung reißt mitten in der Antwort ab: Das SDK verpackt den Netzwerkfehler ohne eigenen Typ
	if (err instanceof Anthropic.AnthropicError && !(err instanceof Anthropic.APIError) && err.cause) {
		throw new UnavailableError(`Verbindung zu Claude abgebrochen: ${err.message}`);
	}
	if (err instanceof Anthropic.APIError && err.status !== undefined) {
		if (err.status === 402 || err.status === 429) throw new UnavailableError(`Claude: Kontingent bzw. Ratenlimit erreicht (HTTP ${err.status}) – später erneut versuchen.`);
		if (err.status >= 500) throw new UnavailableError(`Claude ist überlastet (HTTP ${err.status}) – später erneut versuchen.`);
	}
	throw err;
};

export class ClaudeExtractor implements RecipeExtractor {
	readonly name = 'claude';
	private client: Anthropic;

	constructor(
		apiKey: string,
		private model: string,
		private effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
	) {
		this.client = new Anthropic({ apiKey });
	}

	async extract(images: ExtractorImage[], hints: ExtractorHints): Promise<ExtractionOutput> {
		const blocks: Anthropic.Beta.Messages.BetaContentBlockParam[] = [];
		images.forEach((img, i) => {
			blocks.push({ type: 'text', text: `${vorlageLabel(img)} ${i + 1} von ${images.length}:` });
			const data = img.data.toString('base64');
			// PDFs als Dokument: Claude liest Text und Seitenbilder
			blocks.push(
				img.mime === 'application/pdf'
					? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
					: { type: 'image', source: { type: 'base64', media_type: img.mime, data } }
			);
		});
		blocks.push({ type: 'text', text: userPrompt(hints, images) });
		return this.ask(SYSTEM_PROMPT, blocks);
	}

	async extractText(text: string, hints: ExtractorHints): Promise<ExtractionOutput> {
		return this.ask(`${SYSTEM_PROMPT}\n\n${WEB_PROMPT}`, [{ type: 'text' as const, text: webUserPrompt(text, hints) }]);
	}

	async classify(items: ClassifyItem[]): Promise<ClassifyResult> {
		const response = await this.client.beta.messages.parse({
			model: this.model,
			max_tokens: 8000,
			system: CLASSIFY_PROMPT,
			output_config: { effort: 'low', format: betaZodOutputFormat(ClassifyResultSchema) },
			betas: ['server-side-fallback-2026-07-01'],
			fallbacks: 'default',
			messages: [{ role: 'user', content: classifyUserPrompt(items) }]
		}).catch(unavailable);
		if (!response.parsed_output) throw new Error('Einordnung konnte nicht gelesen werden.');
		return response.parsed_output;
	}

	async estimateTimes(items: TimesItem[]): Promise<TimesResult> {
		const response = await this.client.beta.messages.parse({
			model: this.model,
			max_tokens: 8000,
			system: TIMES_PROMPT,
			output_config: { effort: 'low', format: betaZodOutputFormat(TimesResultSchema) },
			betas: ['server-side-fallback-2026-07-01'],
			fallbacks: 'default',
			messages: [{ role: 'user', content: timesUserPrompt(items) }]
		}).catch(unavailable);
		if (!response.parsed_output) throw new Error('Zeiten konnten nicht gelesen werden.');
		return response.parsed_output;
	}

	async translate(content: TranslateInput, from: string, to: string): Promise<TranslateOutput> {
		const response = await this.client.beta.messages.parse({
			model: this.model,
			max_tokens: 16000,
			system: TRANSLATE_PROMPT,
			output_config: { effort: 'low', format: betaZodOutputFormat(TranslateResultSchema) },
			betas: ['server-side-fallback-2026-07-01'],
			fallbacks: 'default',
			messages: [{ role: 'user', content: translateUserPrompt(content, from, to) }]
		}).catch(unavailable);
		if (response.stop_reason === 'max_tokens') throw new Error('Übersetzung abgeschnitten.');
		if (!response.parsed_output) throw new Error('Übersetzung konnte nicht gelesen werden.');
		return { result: response.parsed_output, model: response.model };
	}

	private async ask(
		system: string,
		content: Anthropic.Beta.Messages.BetaContentBlockParam[]
	): Promise<ExtractionOutput> {
		// Gestreamt, weil das SDK Anfragen mit so vielen Tokens sonst ablehnt („Streaming is required …“).
		// Das Ergebnis lesen wir selbst: Das SDK würde eine abgeschnittene Antwort schon vor der Prüfung
		// von stop_reason als JSON-Fehler melden.
		const format = betaZodOutputFormat(ExtractionResultSchema);
		const response = await this.client.beta.messages.stream({
			model: this.model,
			max_tokens: 32000,
			system,
			thinking: { type: 'adaptive' },
			output_config: { effort: this.effort, format: { type: format.type, schema: format.schema } },
			betas: ['server-side-fallback-2026-07-01'],
			fallbacks: 'default',
			messages: [{ role: 'user', content }]
		}).finalMessage().catch(unavailable);

		if (response.stop_reason === 'refusal') {
			throw new Error('Die Erkennung wurde vom Modell abgelehnt.');
		}
		if (response.stop_reason === 'max_tokens') {
			throw new Error('Antwort abgeschnitten (zu viele Rezepte auf einmal?).');
		}
		const text = response.content.find((b) => b.type === 'text')?.text;
		let result: ExtractionResult;
		try {
			result = format.parse(text ?? '');
		} catch {
			throw new Error('Antwort konnte nicht gelesen werden.');
		}

		return {
			result,
			provider: this.name,
			model: response.model,
			tokensIn: response.usage.input_tokens,
			tokensOut: response.usage.output_tokens,
			raw: result
		};
	}
}
