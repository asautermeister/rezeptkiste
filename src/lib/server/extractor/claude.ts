import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { ClassifyResultSchema, ExtractionResultSchema, type ClassifyResult } from '#lib/recipe.ts';
import { CLASSIFY_PROMPT, SYSTEM_PROMPT, userPrompt, vorlageLabel, WEB_PROMPT, webUserPrompt } from './prompt.ts';
import { classifyUserPrompt, type ClassifyItem, type ExtractorHints, type ExtractorImage, type ExtractionOutput, type RecipeExtractor } from './types.ts';


export class ClaudeExtractor implements RecipeExtractor {
	readonly name = 'claude';
	private client = new Anthropic();

	constructor(
		private model: string,
		private effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
	) {}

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
		});
		if (!response.parsed_output) throw new Error('Einordnung konnte nicht gelesen werden.');
		return response.parsed_output;
	}

	private async ask(
		system: string,
		content: Anthropic.Beta.Messages.BetaContentBlockParam[]
	): Promise<ExtractionOutput> {
		const response = await this.client.beta.messages.parse({
			model: this.model,
			max_tokens: 32000,
			system,
			thinking: { type: 'adaptive' },
			output_config: { effort: this.effort, format: betaZodOutputFormat(ExtractionResultSchema) },
			betas: ['server-side-fallback-2026-07-01'],
			fallbacks: 'default',
			messages: [{ role: 'user', content }]
		});

		if (response.stop_reason === 'refusal') {
			throw new Error('Die Erkennung wurde vom Modell abgelehnt.');
		}
		if (response.stop_reason === 'max_tokens') {
			throw new Error('Antwort abgeschnitten (zu viele Rezepte auf einmal?).');
		}
		const result = response.parsed_output;
		if (!result) throw new Error('Antwort konnte nicht gelesen werden.');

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
