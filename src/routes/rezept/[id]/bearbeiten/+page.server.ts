import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { COURSES } from '#lib/course.ts';
import { IngredientSchema, StepSchema } from '#lib/recipe.ts';
import { getRecipe, listOrigins, saveRecipe } from '#lib/server/recipes.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const recipe = getRecipe(Number(params.id));
	if (!recipe) error(404, 'Rezept nicht gefunden');
	return { recipe, origins: listOrigins() };
};

const num = z.number().nonnegative().nullable();
const FormSchema = z.object({
	title: z.string().trim().min(1, 'Titel fehlt').max(200),
	description: z.string().trim().nullable(),
	servings_qty: num,
	servings_unit: z.string().trim().nullable(),
	prep_min: num,
	cook_min: num,
	rest_min: num,
	source_text: z.string().trim().nullable(),
	origin: z.string().trim().max(100).nullable(),
	source_url: z
		.string()
		.trim()
		.max(2000)
		.refine((s) => s === '' || /^https?:\/\/\S+$/i.test(s), 'Link muss mit http:// oder https:// beginnen')
		.nullable(),
	course: z.enum(COURSES).nullable(),
	ingredients: z.array(IngredientSchema),
	steps: z.array(StepSchema),
	notes: z.string().trim().nullable(),
	tags: z.array(z.string().trim().min(1).max(40)).max(20)
});

export const actions: Actions = {
	default: async ({ request, params, locals }) => {
		const id = Number(params.id);
		if (!getRecipe(id)) error(404);
		const form = await request.formData();
		let parsed;
		try {
			parsed = FormSchema.safeParse(JSON.parse(String(form.get('data') ?? '')));
		} catch {
			return fail(400, { error: 'Ungültige Eingabe.' });
		}
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues.map((i) => i.message).join(', ') });
		}
		const d = parsed.data;
		const empty = (s: string | null) => (s ? s : null);
		saveRecipe(
			id,
			{
				...d,
				description: empty(d.description),
				servings_unit: empty(d.servings_unit),
				source_text: empty(d.source_text),
				origin: empty(d.origin),
				source_url: empty(d.source_url),
				notes: empty(d.notes),
				ingredients: d.ingredients.filter((i) => i.item.trim()),
				steps: d.steps.filter((s) => s.text.trim())
			},
			{ status: 'ready', by: locals.user!.name }
		);
		redirect(303, `/rezept/${id}`);
	}
};
