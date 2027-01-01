import type { ClassifyResult, TimesResult } from '#lib/recipe.ts';
import type { ClassifyItem, ExtractorHints, ExtractorImage, ExtractionOutput, RecipeExtractor, TimesItem, TranslateInput, TranslateOutput } from './types.ts';

/** Für Entwicklung und Tests ohne API-Key: liefert immer dasselbe Beispielrezept. */
export class MockExtractor implements RecipeExtractor {
	readonly name = 'mock';

	async extract(images: ExtractorImage[]): Promise<ExtractionOutput> {
		await new Promise((r) => setTimeout(r, 1500));
		// PDF mit „MOCK:KEIN-REZEPT“ im Inhalt: Fehlerfall testen
		if (images.some((i) => i.mime === 'application/pdf' && i.data.includes('MOCK:KEIN-REZEPT'))) {
			return { provider: this.name, model: 'mock', result: { script: 'print', confidence: 'low', uncertain: [], recipes: [] } };
		}
		return {
			provider: this.name,
			model: 'mock',
			result: {
				script: 'handwriting_kurrent',
				confidence: 'medium',
				uncertain: images.length > 1 ? [] : ['Backzeit verwischt'],
				recipes: [
					{
						title: 'Omas Marmorkuchen',
						description: 'Saftiger Rührkuchen aus der Gugelhupfform.',
						servings_qty: 1,
						servings_unit: 'Gugelhupf',
						prep_min: 20,
						cook_min: 60,
						rest_min: null,
						est_min: 80,
						origin: 'Oma Hilde',
						ingredients: [
							{ group: null, qty: 0.5, qty_max: null, unit: 'pound_de', item: 'Butter', note: 'weich', original: '½ Pfd. Butter' },
							{ group: null, qty: 250, qty_max: null, unit: 'g', item: 'Zucker', note: null, original: '250 gr Zucker' },
							{ group: null, qty: 4, qty_max: null, unit: 'piece', item: 'Eier', note: null, original: '4 Eier' },
							{ group: null, qty: 2, qty_max: null, unit: 'cup_de', item: 'Mehl', note: null, original: '2 Tassen Mehl' },
							{ group: null, qty: 1, qty_max: null, unit: 'packet', item: 'Backpulver', note: null, original: '1 Päckchen Backpulver' },
							{ group: 'Für den dunklen Teig', qty: 2, qty_max: 3, unit: 'tbsp', item: 'Kakao', note: null, original: '2-3 Eßl. Kakao' },
							{ group: 'Für den dunklen Teig', qty: null, qty_max: null, unit: null, item: 'Milch', note: 'etwas', original: 'etwas Milch' }
						],
						steps: [
							{ text: 'Butter mit Zucker schaumig rühren, die Eier einzeln unterrühren.' },
							{ text: 'Mehl mit Backpulver mischen und unterheben.' },
							{ text: 'Ein Drittel des Teigs mit Kakao und Milch verrühren.' },
							{ text: 'Abwechselnd in die gefettete Form geben, mit einer Gabel marmorieren.' },
							{ text: 'Bei mittlerer Hitze etwa 1 Stunde backen.' }
						],
						notes: null,
						course: 'gebaeck',
						tags: ['Kuchen', 'vegetarisch'],
						source_lang: 'de'
					}
				]
			}
		};
	}

	/** Webseiten-Import: übernimmt den Titel aus dem Text („Titel: …“), Rest fest. */
	async extractText(text: string, hints: ExtractorHints): Promise<ExtractionOutput> {
		// MOCK:LANGSAM: dauert länger, als das Formular wartet (Übernahme im Hintergrund testen)
		await new Promise((r) => setTimeout(r, /MOCK:LANGSAM/.test(text) ? 25_000 : 800));
		// zum Testen der Fehlerfälle; MOCK:POLNISCH: Vorlage in einer Sprache, die die App nicht anbietet
		if (/MOCK:KEIN-REZEPT/.test(text)) return { provider: this.name, model: 'mock', result: { script: 'print', confidence: 'low', uncertain: [], recipes: [] } };
		if (/MOCK:FEHLER/.test(text)) throw new Error('Testfehler der Erkennung.');
		const title = /^Titel: (.+)$/m.exec(text)?.[1] ?? 'Rezept von einer Webseite';
		return {
			provider: this.name,
			model: 'mock',
			result: {
				script: 'print',
				confidence: 'high',
				uncertain: [],
				recipes: [
					{
						title,
						description: `Importiert von ${hints.url ?? 'einer Webseite'}.`,
						servings_qty: 4,
						servings_unit: 'Portionen',
						// MOCK:OHNE-ZEIT: nur die Garzeit steht auf der Seite
						prep_min: /MOCK:OHNE-ZEIT/.test(text) ? null : 15,
						cook_min: 20,
						rest_min: null,
						est_min: 35,
						origin: null,
						ingredients: [
							{ group: null, qty: 600, qty_max: null, unit: 'g', item: 'Maultaschen', note: 'aus dem Kühlregal', original: '600 g Maultaschen (Kühlregal)' },
							{ group: null, qty: 0.5, qty_max: null, unit: 'head', item: 'Wirsing', note: null, original: '½ Kopf Wirsing' },
							{ group: null, qty: 1, qty_max: null, unit: 'piece', item: 'Zwiebel', note: null, original: '1 Zwiebel' },
							{ group: null, qty: 200, qty_max: null, unit: 'ml', item: 'Sahne', note: null, original: '200 ml Sahne' }
						],
						steps: [
							{ text: 'Maultaschen in Streifen schneiden und in einer Pfanne anbraten.' },
							{ text: 'Wirsing und Zwiebel dazugeben und mitbraten.' },
							{ text: 'Mit Sahne ablöschen und kurz köcheln lassen.' }
						],
						notes: null,
						course: 'hauptgericht',
						tags: ['Pfannengericht', 'Kohl', 'Schwein'],
						source_lang: /MOCK:POLNISCH/.test(text) ? 'pl-PL' : 'de'
					}
				]
			}
		};
	}

	/**
	 * „Übersetzung“ mit Kennzeichen [en] vor jedem Text – so sieht man im Test, welche Fassung gezeigt wird.
	 * MOCK:UEBERSETZUNG-FEHLER im Titel: Fehlerfall. MOCK:ENGLISCH im Titel: Original ist in Wahrheit Englisch.
	 */
	async translate(content: TranslateInput, from: string, to: string): Promise<TranslateOutput> {
		await new Promise((r) => setTimeout(r, /MOCK:LANGSAM/.test(content.title) ? 3000 : 300));
		if (/MOCK:UEBERSETZUNG-FEHLER/.test(content.title)) throw new Error('Beispiel-Fehler bei der Übersetzung.');
		const tag = (s: string) => `[${to}] ${s}`;
		const opt = (s: string | null) => (s === null ? null : tag(s));
		return {
			model: 'mock',
			result: {
				source_lang: /MOCK:ENGLISCH/.test(content.title) ? 'en' : from,
				title: tag(content.title),
				description: opt(content.description),
				ingredients: content.ingredients.map((i) => ({ group: opt(i.group), item: tag(i.item), note: opt(i.note) })),
				steps: content.steps.map(tag),
				notes: opt(content.notes)
			}
		};
	}

	/** Je Schritt 10 Minuten zur bekannten Zeit dazu – im Test nachrechenbar. MOCK:ZEIT-FEHLER im Titel: Fehlerfall. */
	async estimateTimes(items: TimesItem[]): Promise<TimesResult> {
		if (items.some((i) => /MOCK:ZEIT-FEHLER/.test(i.title))) throw new Error('Beispiel-Fehler beim Schätzen.');
		return { results: items.map((i) => ({ id: i.id, est_min: (i.prep_min ?? 0) + (i.cook_min ?? 0) + 10 * i.steps.split('\n').length })) };
	}

	/** Einordnung nach Stichworten – gut genug für Tests. */
	async classify(items: ClassifyItem[]): Promise<ClassifyResult> {
		const has = (i: ClassifyItem, re: RegExp) => re.test([i.title, ...i.tags].join(' '));
		return {
			results: items.map((i) => ({
				id: i.id,
				course: has(i, /kuchen|torte|plätzchen|gebäck|brot/i)
					? 'gebaeck'
					: has(i, /pudding|creme|mousse|eis\b|nachspeise|dessert/i)
						? 'nachspeise'
						: has(i, /suppe/i)
							? 'suppe'
							: 'hauptgericht',
				tags: [
					...(i.ingredients.some((x) => /speck|schinken|fleisch|hack|wurst|huhn|fisch|lachs/i.test(x)) ? [] : ['vegetarisch']),
					...(i.ingredients.some((x) => /wirsing|kohl/i.test(x)) ? ['Kohl'] : []),
					...(i.ingredients.some((x) => /speck|schinken/i.test(x)) ? ['Schwein'] : []),
					...(has(i, /kuchen/i) ? ['Kuchen'] : []),
					...(has(i, /pfanne/i) ? ['Pfannengericht'] : [])
				]
			}))
		};
	}
}
