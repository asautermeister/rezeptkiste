import type { ClassifyResult, ExtractionResult } from '#lib/recipe.ts';

export interface ExtractorImage {
	data: Buffer;
	mime: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
}

export interface ExtractorHints {
	cookbook?: string | null;
	page?: string | null;
	/** Adresse der Webseite beim Import */
	url?: string | null;
}

export interface ExtractionOutput {
	result: ExtractionResult;
	provider: string;
	model: string;
	tokensIn?: number;
	tokensOut?: number;
	raw?: unknown;
}

/** Austauschbare Rezept-Erkennung (Claude, später z. B. lokal per Ollama). */
export interface RecipeExtractor {
	readonly name: string;
	extract(images: ExtractorImage[], hints: ExtractorHints): Promise<ExtractionOutput>;
	/** Rezept aus Text (z. B. von einer Webseite) ins Rezeptformat bringen. */
	extractText(text: string, hints: ExtractorHints): Promise<ExtractionOutput>;
	/** Gang und feste Kategorien für bestehende Rezepte bestimmen – nur Text, kein Foto. */
	classify(items: ClassifyItem[]): Promise<ClassifyResult>;
}

export interface ClassifyItem {
	id: number;
	title: string;
	description?: string | null;
	ingredients: string[];
	/** Schritte, gekürzt */
	steps?: string;
	tags: string[];
}

export function classifyUserPrompt(items: ClassifyItem[]) {
	return JSON.stringify(
		items.map((i) => ({
			id: i.id,
			titel: i.title,
			beschreibung: i.description || undefined,
			zutaten: i.ingredients.slice(0, 25),
			zubereitung: i.steps || undefined,
			bisher: i.tags
		}))
	);
}
