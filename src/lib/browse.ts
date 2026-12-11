/**
 * Blättern zwischen Rezepten (Wischen am Handy, Pfeiltasten am Rechner).
 * Die Startseite merkt sich ihre aktuelle Reihenfolge – mit Suche und Filter – in der sessionStorage;
 * ohne diesen Kontext (direkter Link) gilt die Reihenfolge, die der Server mitliefert.
 */
export interface Neighbor {
	id: number;
	title: string;
}

const KEY = 'rk-blaettern';
const LIST_URL = 'rk-liste';

/** Adresse der Übersicht mit der zuletzt benutzten Suche und den Filtern. */
export function listUrl() {
	try {
		const u = sessionStorage.getItem(LIST_URL);
		return u?.startsWith('/') ? u : '/';
	} catch {
		return '/';
	}
}

export function rememberList(items: Neighbor[], url: string) {
	try {
		sessionStorage.setItem(KEY, JSON.stringify(items.map((i) => [i.id, i.title])));
		sessionStorage.setItem(LIST_URL, url);
	} catch {
		/* privates Fenster o. Ä. – dann eben Server-Reihenfolge */
	}
}

export function neighborsFromList(id: number): { prev: Neighbor | null; next: Neighbor | null } | null {
	let list: [number, string][];
	try {
		list = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
	} catch {
		return null;
	}
	const i = list.findIndex(([x]) => x === id);
	if (i < 0) return null;
	const pick = (e: [number, string] | undefined) => (e ? { id: e[0], title: e[1] } : null);
	return { prev: pick(list[i - 1]), next: pick(list[i + 1]) };
}

/** Richtung der laufenden Blätter-Navigation, für die Seitenübergangs-Animation (app.css). */
export function setSwipeDirection(dir: 'next' | 'prev' | null) {
	if (dir) document.documentElement.dataset.swipe = dir;
	else delete document.documentElement.dataset.swipe;
}

/** Eingaben, in denen Pfeiltasten und Wischen ihre normale Bedeutung behalten. */
export function isEditable(el: EventTarget | null) {
	return el instanceof HTMLElement && (el.isContentEditable || !!el.closest('input, textarea, select, [data-noswipe]'));
}
