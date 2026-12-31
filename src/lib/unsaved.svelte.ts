import { beforeNavigate } from '$app/navigation';
import { tick } from 'svelte';

type Values = Map<string, string>;

/** Alle Werte eines Formulars je Feldname (Mehrfachauswahl zusammengefasst) */
function read(form: HTMLFormElement): Values {
	const out: Values = new Map();
	for (const [k, v] of new FormData(form)) out.set(k, `${out.has(k) ? `${out.get(k)}\n` : ''}${String(v)}`);
	return out;
}

const same = (a: Values, b: Values) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);

/**
 * Merkt sich den gespeicherten Stand von Formularen und fragt nach, bevor man mit
 * nicht gespeicherten Änderungen die Seite verlässt. Zurückgenommene Änderungen zählen nicht.
 * Beim Aufbau der Komponente aufrufen (nutzt beforeNavigate).
 */
export function trackUnsaved(question: () => string, onDiscard?: () => void) {
	const saved = new Map<string, { form: HTMLFormElement; values: Values }>();
	const dirty = $state<Record<string, boolean>>({});

	function check(id: string) {
		const s = saved.get(id);
		return (dirty[id] = !!s && !same(s.values, read(s.form)));
	}

	beforeNavigate((nav) => {
		const { from, to } = nav;
		if (!nav.willUnload && to && from && to.url.pathname === from.url.pathname && to.url.search === from.url.search) return;
		if (![...saved.keys()].map(check).some(Boolean)) return;
		// Beim Schließen oder Neuladen fragt der Browser selbst
		if (nav.willUnload || !confirm(question())) nav.cancel();
		else onDiscard?.();
	});

	return {
		dirty,
		/**
		 * Ans Formular hängen: {@attach unsaved.form(kennung)}. Die Kennung muss ein fester Wert oder ein eigenes
		 * $derived sein: Hängt sie an neu geladenen Daten, gälte nach jedem Laden der aktuelle Stand als gespeichert.
		 */
		form: (id: string) => (form: HTMLFormElement) => {
			// erst wenn alle Werte im Formular stehen
			void tick().then(() => saved.set(id, { form, values: read(form) }));
			const onInput = () => void tick().then(() => check(id));
			form.addEventListener('input', onInput);
			form.addEventListener('change', onInput);
			return () => {
				form.removeEventListener('input', onInput);
				form.removeEventListener('change', onInput);
				if (saved.get(id)?.form === form) saved.delete(id);
				delete dirty[id];
			};
		},
		/** Jetziger Stand ist gespeichert – mit key nur dieses eine Feld (z. B. nach dem Zurücksetzen) */
		async markSaved(id: string, key?: string) {
			await tick();
			const s = saved.get(id);
			if (!s) return;
			const now = read(s.form);
			if (!key) s.values = now;
			else if (now.has(key)) s.values.set(key, now.get(key)!);
			else s.values.delete(key);
			check(id);
		}
	};
}
