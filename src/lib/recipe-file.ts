/**
 * Rezepte als JSON-Datei: das Austauschformat für Import und Export unter „Daten & Backup“.
 * Beschrieben in docs/rezepte-json.md. Änderungen am Format nur mit neuer `version`.
 */
import { z } from 'zod';
import { COURSES } from './course.ts';

export const RECIPE_FILE_FORMAT = 'rezeptkiste/rezepte';
/** 2: Wortlaut der Zutaten (`original`) und jede Sprache als `lang`. Dateien der Version 1 gehen weiter. */
export const RECIPE_FILE_VERSION = 2;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILE_RECIPES = 5000;

/** Sprachcode wie „de“ – auch Sprachen, die die App nicht anbietet */
export const FILE_LANG = /^[a-z]{2,3}$/;

const text = z.string().trim().max(20_000);
const optional = text.nullish().transform((v) => v || null);
const short = z.string().trim().max(300).nullish().transform((v) => v || null);
const amount = z.number().nonnegative().max(1_000_000).nullish().transform((v) => v ?? null);

// strictObject: ein vertippter Feldname soll auffallen, statt dass still etwas fehlt
export const FileIngredientSchema = z.strictObject({
	/** Zwischenüberschrift, z. B. „Für den Teig“ */
	group: short,
	quantity: amount,
	/** Obergrenze bei Spannen („2–3“) */
	quantity_max: amount,
	/** Einheiten-Code aus units.ts; Unbekanntes landet als Notiz an der Zutat */
	unit: short,
	name: z.string().trim().min(1).max(300),
	note: short,
	/** ab Version 2: Wortlaut der Zeile in der Vorlage, z. B. „½ Pfd. Butter“ */
	original: optional
});

export const FileRecipeSchema = z.strictObject({
	title: z.string().trim().min(1).max(300),
	/** Sprache der Texte; ohne Angabe die erste eingestellte Rezeptsprache */
	lang: z.string().regex(FILE_LANG).nullish().transform((v) => v ?? null),
	description: optional,
	servings: z
		.strictObject({ quantity: amount, unit: short })
		.nullish()
		.transform((v) => v ?? { quantity: null, unit: null }),
	prep_min: amount,
	cook_min: amount,
	rest_min: amount,
	/** Von wem das Rezept stammt, z. B. „Oma Hilde“ */
	origin: short,
	/** Fundstelle, z. B. „Omas Karteikasten“ oder ein Buch */
	source: optional,
	// nur http(s): der Link wird in der App anklickbar
	source_url: z
		.string()
		.trim()
		.max(2000)
		.regex(/^(https?:\/\/\S+)?$/i)
		.nullish()
		.transform((v) => v || null),
	course: z.enum(COURSES).nullish().transform((v) => v ?? null),
	tags: z.array(z.string().trim().min(1).max(100)).max(100).nullish().transform((v) => v ?? []),
	ingredients: z.array(FileIngredientSchema).max(500).nullish().transform((v) => v ?? []),
	steps: z.array(text.min(1)).max(500).nullish().transform((v) => v ?? []),
	notes: optional
});
export type FileRecipe = z.output<typeof FileRecipeSchema>;

export const RecipeFileSchema = z.strictObject({
	format: z.literal(RECIPE_FILE_FORMAT),
	version: z.union([z.literal(1), z.literal(RECIPE_FILE_VERSION)]),
	recipes: z.array(FileRecipeSchema).min(1).max(MAX_FILE_RECIPES)
});

export const recipeFile = (recipes: FileRecipe[]) => ({ format: RECIPE_FILE_FORMAT, version: RECIPE_FILE_VERSION, recipes });

/** Was an der Datei nicht stimmt – die Seite macht daraus einen Satz in der Sprache der Oberfläche */
export interface FileProblem {
	/** Nummer des Rezepts ab 1; null = betrifft die Datei selbst */
	recipe: number | null;
	title: string | null;
	field: string;
	kind: 'missing' | 'type' | 'unknown' | 'value' | 'tooBig' | 'tooSmall';
}

/** Zod-Meldungen in Rezept, Feld und Art übersetzen */
export function fileProblems(err: z.ZodError, raw: unknown): FileProblem[] {
	const at = (path: PropertyKey[]) => path.reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<PropertyKey, unknown>)[k] : undefined), raw);
	return err.issues.flatMap((i) => {
		const inRecipe = i.path[0] === 'recipes' && typeof i.path[1] === 'number';
		const title = inRecipe ? at([...i.path.slice(0, 2), 'title']) : null;
		const name = (path: PropertyKey[]) => path.map((k) => (typeof k === 'number' ? `${k + 1}.` : String(k))).join(' ');
		const path = inRecipe ? i.path.slice(2) : i.path;
		const base = { recipe: inRecipe ? (i.path[1] as number) + 1 : null, title: typeof title === 'string' ? title.slice(0, 80) : null };
		if (i.code === 'unrecognized_keys') return i.keys.map((k) => ({ ...base, field: name([...path, k.slice(0, 60)]), kind: 'unknown' as const }));
		const kind =
			at(i.path) === undefined ? 'missing' : i.code === 'invalid_type' ? 'type' : i.code === 'too_big' ? 'tooBig' : i.code === 'too_small' ? 'tooSmall' : 'value';
		return [{ ...base, field: name(path), kind: kind as FileProblem['kind'] }];
	});
}
