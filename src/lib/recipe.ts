import { z } from 'zod';
import { COURSES } from './course.ts';
import { VOCAB_TAGS } from './tags.ts';
import { UNIT_CODES } from './units.ts';

/** Quellenlinks werden anklickbar: nur http(s), alles andere (z. B. „javascript:“ aus einem Import) fällt weg. */
export const webUrl = (v: string | null | undefined): string | null => {
	const s = v?.trim() ?? '';
	return /^https?:\/\/\S+$/i.test(s) ? s : null;
};

export const IngredientSchema = z.object({
	group: z.string().nullable().describe('Zwischenüberschrift, z. B. "Für den Teig"; null wenn keine'),
	qty: z.number().nullable().describe('Menge als Zahl (Brüche dezimal, ½ = 0.5); null wenn keine Zahl angegeben'),
	qty_max: z.number().nullable().describe('Obergrenze bei Bereichen wie "2-3"; sonst null'),
	unit: z.enum(UNIT_CODES).nullable().describe('Einheiten-Code; null wenn keine Einheit'),
	item: z.string().describe('Zutat, z. B. "Mehl"'),
	note: z.string().nullable().describe('Zusatz, z. B. "Type 405", "fein gehackt"'),
	original: z.string().describe('Wortlaut der Zeile exakt wie im Original (alte Schreibweise beibehalten)')
});
export type Ingredient = z.infer<typeof IngredientSchema>;

export const StepSchema = z.object({
	text: z.string()
});
export type Step = z.infer<typeof StepSchema>;

export const ExtractedRecipeSchema = z.object({
	title: z.string(),
	description: z.string().nullable(),
	servings_qty: z.number().nullable(),
	servings_unit: z.string().nullable().describe('z. B. "Personen", "Stück", "Blech", "Springform 26 cm"'),
	prep_min: z.number().nullable(),
	cook_min: z.number().nullable(),
	rest_min: z.number().nullable(),
	est_min: z.number().nullable().describe('Gesamtzeit in Minuten, geschätzt, siehe Regeln'),
	origin: z
		.string()
		.nullable()
		.describe('Von wem das Rezept stammt, nur wenn es in der Vorlage steht, z. B. "Oma Hilde", "Tante Erna"; sonst null'),
	ingredients: z.array(IngredientSchema),
	steps: z.array(StepSchema),
	notes: z.string().nullable().describe('Anmerkungen, Tipps, handschriftliche Randnotizen'),
	course: z.enum(COURSES).describe('Gang, siehe Regeln (süße Hauptgerichte wie Kaiserschmarrn = "hauptgericht")'),
	tags: z.array(z.enum(VOCAB_TAGS)).describe('2-5 Kategorien aus der festen Liste'),
	source_lang: z.string().describe('ISO-639-1 Sprache des Originals, z. B. "de"')
});
/** Zeiten bestehender Rezepte nachtragen */
export const TimesResultSchema = z.object({
	results: z.array(z.object({ id: z.number().int(), est_min: z.number().describe('Gesamtzeit in Minuten, siehe Regeln') }))
});
export type TimesResult = z.infer<typeof TimesResultSchema>;

export type ExtractedRecipe = z.infer<typeof ExtractedRecipeSchema>;

export const ExtractionResultSchema = z.object({
	recipes: z.array(ExtractedRecipeSchema),
	script: z
		.enum(['print', 'typewriter', 'fraktur', 'handwriting_latin', 'handwriting_kurrent', 'mixed'])
		.describe('Schriftart der Vorlage'),
	confidence: z.enum(['high', 'medium', 'low']),
	uncertain: z.array(z.string()).describe('Stellen, die schwer lesbar waren (kurz benennen)')
});
export type ExtractionResult = z.infer<typeof ExtractionResultSchema>;

/** Nachträgliche Einordnung bestehender Rezepte (Gang, vegetarisch). */
export const ClassifyResultSchema = z.object({
	results: z.array(
		z.object({
			id: z.number().int(),
			course: z.enum(COURSES),
			tags: z.array(z.enum(VOCAB_TAGS)).describe('Kategorien aus der festen Liste')
		})
	)
});
export type ClassifyResult = z.infer<typeof ClassifyResultSchema>;

/**
 * Übersetzung eines Rezepts: nur die Texte. Mengen, Einheiten und der Wortlaut der Vorlage bleiben
 * beim Original – die Listen kommen in derselben Reihenfolge und Länge zurück.
 */
export const TranslateResultSchema = z.object({
	source_lang: z.string().describe('ISO-639-1 Sprache, in der das Rezept tatsächlich geschrieben ist, z. B. "de"'),
	title: z.string(),
	description: z.string().nullable(),
	ingredients: z.array(
		z.object({
			group: z.string().nullable(),
			item: z.string(),
			note: z.string().nullable()
		})
	),
	steps: z.array(z.string()),
	notes: z.string().nullable()
});
export type TranslateResult = z.infer<typeof TranslateResultSchema>;
