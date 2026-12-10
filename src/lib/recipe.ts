import { z } from 'zod';
import { COURSES } from './course.ts';
import { VOCAB_TAGS } from './tags.ts';
import { UNIT_CODES } from './units.ts';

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
