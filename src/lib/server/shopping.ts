import { db } from './db.ts';

/** Gespeicherte Einkaufslisten (gemeinsam für den Haushalt, wie der Wochenplan). */
export interface ShoppingListInfo {
	id: number;
	title: string;
	from_day: string | null;
	to_day: string | null;
	created_at: string;
	created_by: string | null;
	total: number;
	open: number;
}

export interface ShoppingListItem {
	id: number;
	text: string;
	note: string | null;
	done: 0 | 1;
}

export const MAX_ITEMS = 300;
export const MAX_TEXT = 200;
export const MAX_NOTE = 300;
export const MAX_TITLE = 100;

const clip = (s: string, n: number) => s.trim().slice(0, n);

export function createShoppingList(
	title: string,
	from: string | null,
	to: string | null,
	items: { text: string; note: string | null }[],
	personId: number | null
): number {
	const d = db();
	return d.transaction(() => {
		const id = Number(
			d
				.prepare('INSERT INTO shopping_lists (title, from_day, to_day, created_by_id) VALUES (?, ?, ?, ?)')
				.run(clip(title, MAX_TITLE), from, to, personId).lastInsertRowid
		);
		const ins = d.prepare('INSERT INTO shopping_items (list_id, position, text, note) VALUES (?, ?, ?, ?)');
		items.slice(0, MAX_ITEMS).forEach((it, i) => ins.run(id, i, clip(it.text, MAX_TEXT), it.note ? clip(it.note, MAX_NOTE) : null));
		return id;
	})();
}

/** Zutaten hinten an eine vorhandene Liste anhängen – ganz oder gar nicht. */
export function appendToShoppingList(listId: number, items: { text: string; note: string | null }[]): 'ok' | 'gone' | 'full' {
	const d = db();
	return d.transaction(() => {
		if (!d.prepare('SELECT 1 FROM shopping_lists WHERE id = ?').get(listId)) return 'gone';
		const { n, last } = d
			.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(position), -1) AS last FROM shopping_items WHERE list_id = ?')
			.get(listId) as { n: number; last: number };
		if (n + items.length > MAX_ITEMS) return 'full';
		const ins = d.prepare('INSERT INTO shopping_items (list_id, position, text, note) VALUES (?, ?, ?, ?)');
		items.forEach((it, i) => ins.run(listId, last + 1 + i, clip(it.text, MAX_TEXT), it.note ? clip(it.note, MAX_NOTE) : null));
		return 'ok';
	})();
}

export function shoppingLists(): ShoppingListInfo[] {
	return db()
		.prepare(
			`SELECT l.id, l.title, l.from_day, l.to_day, l.created_at, p.name AS created_by,
				(SELECT COUNT(*) FROM shopping_items i WHERE i.list_id = l.id) AS total,
				(SELECT COUNT(*) FROM shopping_items i WHERE i.list_id = l.id AND i.done = 0) AS open
			 FROM shopping_lists l LEFT JOIN persons p ON p.id = l.created_by_id
			 ORDER BY l.created_at DESC, l.id DESC`
		)
		.all() as ShoppingListInfo[];
}

export function getShoppingList(id: number): (ShoppingListInfo & { items: ShoppingListItem[] }) | null {
	const list = shoppingLists().find((l) => l.id === id);
	if (!list) return null;
	const items = db()
		.prepare('SELECT id, text, note, done FROM shopping_items WHERE list_id = ? ORDER BY position, id')
		.all(id) as ShoppingListItem[];
	return { ...list, items };
}

/** Die zuletzt angelegte Liste – für die Schnittstelle */
export function latestShoppingList() {
	const last = db().prepare('SELECT id FROM shopping_lists ORDER BY created_at DESC, id DESC LIMIT 1').get() as { id: number } | undefined;
	return last ? getShoppingList(last.id) : null;
}

export function setItemDone(listId: number, itemId: number, done: boolean) {
	db().prepare('UPDATE shopping_items SET done = ? WHERE id = ? AND list_id = ?').run(done ? 1 : 0, itemId, listId);
}

/** Eigene Zeile ergänzen (z. B. „Klopapier“), ans Ende der Liste. */
export function addShoppingItem(listId: number, text: string): boolean {
	const t = clip(text, MAX_TEXT);
	if (!t) return false;
	const d = db();
	return d.transaction(() => {
		const { n, last } = d
			.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(position), -1) AS last FROM shopping_items WHERE list_id = ?')
			.get(listId) as { n: number; last: number };
		if (n >= MAX_ITEMS) return false;
		d.prepare('INSERT INTO shopping_items (list_id, position, text) VALUES (?, ?, ?)').run(listId, last + 1, t);
		return true;
	})();
}

export function removeShoppingItem(listId: number, itemId: number) {
	db().prepare('DELETE FROM shopping_items WHERE id = ? AND list_id = ?').run(itemId, listId);
}

export function deleteShoppingList(id: number) {
	db().prepare('DELETE FROM shopping_lists WHERE id = ?').run(id);
}
