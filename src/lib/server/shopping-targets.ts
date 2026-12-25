/**
 * Ziele für die standardisierte Zutatenliste, die auf dem Server laufen (siehe docs/zutatenliste.md).
 * Ziele im Browser – Text kopieren, Teilen, Datei – brauchen keinen Server und stehen in der Seite.
 *
 * Neue Anbindung (z. B. eine Einkaufslisten-App mit API): ein Objekt nach ShoppingTarget schreiben und
 * unten in TARGETS eintragen. Zugangsdaten gehören in die Einstellungen (settings-schema.ts), nie ins Repo.
 */
import type { IngredientList } from '#lib/ingredient-list.ts';
import { translate, type Dict, type Key, type UiLang } from '#lib/i18n/index.ts';
import { appendToShoppingList, createShoppingList } from './shopping.ts';

/** Text-Schlüssel ohne Platzhalter (de.ts/en.ts) */
export type TextKey = { [K in Key]: Dict[K] extends string ? K : never }[Key];

export interface TargetContext {
	personId: number | null;
	uiLang: UiLang;
	/** Vorhandene Einkaufsliste der Rezeptkiste, an die angehängt wird; null = neue anlegen */
	into: number | null;
}

export type TargetResult =
	/** Weiter auf eine Seite, z. B. die gespeicherte Liste */
	| { ok: true; redirect: string }
	/** Erledigt, Meldung (Text-Schlüssel) anzeigen */
	| { ok: true; message: TextKey }
	/** Fehlgeschlagen, Meldung für die Person */
	| { ok: false; message: string };

export interface ShoppingTarget {
	/** Kennung im Formular, nur a–z, 0–9 und - */
	id: string;
	/** Beschriftung des Knopfs (Text-Schlüssel in de.ts/en.ts) */
	label: TextKey;
	/** Ist das Ziel eingerichtet? Nicht eingerichtete Ziele werden nicht angezeigt. */
	available(): boolean;
	send(list: IngredientList, ctx: TargetContext): Promise<TargetResult> | TargetResult;
}

/** Die eigene Einkaufsliste der Rezeptkiste: speichern, beim Einkaufen abhaken. */
const rezeptkiste: ShoppingTarget = {
	id: 'rezeptkiste',
	label: 'shop.save',
	available: () => true,
	send(list, ctx) {
		const items = list.items.map((i) => ({ text: i.text, note: i.recipes.join(', ') || null }));
		if (ctx.into !== null) {
			const r = appendToShoppingList(ctx.into, items);
			if (r !== 'ok') return { ok: false, message: translate(ctx.uiLang, r === 'gone' ? 'shop.errGone' : 'shop.errNoRoom') };
			return { ok: true, redirect: `/einkaufsliste/${ctx.into}` };
		}
		const id = createShoppingList(list.title, list.from, list.to, items, ctx.personId);
		return { ok: true, redirect: `/einkaufsliste/${id}` };
	}
};

const TARGETS: ShoppingTarget[] = [rezeptkiste];

export const availableTargets = () => TARGETS.filter((t) => t.available()).map((t) => ({ id: t.id, label: t.label }));

export const findTarget = (id: string) => TARGETS.find((t) => t.id === id && t.available()) ?? null;
