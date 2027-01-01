import type { ClassifyResult, TimesResult } from '#lib/recipe.ts';
import {
	UnavailableError,
	type ClassifyItem,
	type ExtractionOutput,
	type ExtractorHints,
	type ExtractorImage,
	type RecipeExtractor,
	type TimesItem,
	type TranslateInput,
	type TranslateOutput
} from './types.ts';

const text = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Auch die Nächsten sind gescheitert; cause = Fehler der letzten versuchten KI (der Text nennt alle). */
export class ChainError extends Error {}

/**
 * Mehrere KIs der Reihe nach: Ist eine gerade nicht nutzbar (Kontingent, Überlastung, nicht
 * erreichbar – UnavailableError), übernimmt die nächste. Andere Fehler (falscher Schlüssel, falsches
 * Modell, unlesbare Antwort) gehen durch, sonst fiele eine falsche Einstellung nie auf.
 */
export class ChainExtractor implements RecipeExtractor {
	readonly name: string;
	private readonly list: RecipeExtractor[];

	constructor(list: RecipeExtractor[]) {
		this.name = list[0].name;
		this.list = list;
	}

	extract(images: ExtractorImage[], hints: ExtractorHints): Promise<ExtractionOutput> {
		return this.run((x) => x.extract(images, hints));
	}

	extractText(input: string, hints: ExtractorHints): Promise<ExtractionOutput> {
		return this.run((x) => x.extractText(input, hints));
	}

	classify(items: ClassifyItem[]): Promise<ClassifyResult> {
		return this.run((x) => x.classify(items));
	}

	estimateTimes(items: TimesItem[]): Promise<TimesResult> {
		return this.run((x) => x.estimateTimes(items));
	}

	translate(content: TranslateInput, from: string, to: string): Promise<TranslateOutput> {
		return this.run((x) => x.translate(content, from, to));
	}

	private async run<T>(call: (x: RecipeExtractor) => Promise<T>): Promise<T> {
		const failed: string[] = [];
		for (const [i, x] of this.list.entries()) {
			try {
				return await call(x);
			} catch (err) {
				const more = i < this.list.length - 1;
				if (!i && !(err instanceof UnavailableError)) throw err;
				failed.push(i ? `${i + 1}. KI: ${text(err)}` : text(err));
				if (!more || !(err instanceof UnavailableError)) throw i ? new ChainError(failed.join(' '), { cause: err }) : err;
				console.warn(`${text(err)} Die nächste KI übernimmt.`);
			}
		}
		throw new Error('Keine KI eingerichtet.');
	}
}
