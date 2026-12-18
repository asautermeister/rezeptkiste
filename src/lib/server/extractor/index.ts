import { config } from '../config.ts';
import { ClaudeExtractor } from './claude.ts';
import { GeminiExtractor } from './gemini.ts';
import { MockExtractor } from './mock.ts';
import { OpenAIExtractor } from './openai.ts';
import type { RecipeExtractor } from './types.ts';

let instance: RecipeExtractor | undefined;

export function extractor(): RecipeExtractor {
	if (instance) return instance;
	switch (config.extractor) {
		case 'claude':
			instance = new ClaudeExtractor(config.extractorModel ?? 'claude-opus-5-5', config.extractorEffort);
			break;
		case 'gemini':
			instance = new GeminiExtractor(
				config.geminiApiKey,
				config.extractorModel ?? 'gemini-3.6-flash',
				config.geminiFallback
			);
			break;
		case 'openai':
			if (!config.extractorModel) {
				throw new Error('Für EXTRACTOR=openai bitte EXTRACTOR_MODEL setzen (Modell bzw. bei Azure der Deployment-Name).');
			}
			instance = new OpenAIExtractor(config.openaiBaseUrl, config.openaiApiKey, config.extractorModel);
			break;
		case 'mock':
			instance = new MockExtractor();
			break;
		default:
			throw new Error(`Unbekannter EXTRACTOR: ${config.extractor}`);
	}
	return instance;
}

export type { RecipeExtractor } from './types.ts';
