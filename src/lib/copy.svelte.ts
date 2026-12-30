import { t } from './i18n/t.ts';

/**
 * Text in die Zwischenablage kopieren. Ohne HTTPS gibt es keine Zwischenablage-API; dann geht es über
 * ein unsichtbares Textfeld auf dem alten Weg. Gibt zurück, ob es geklappt hat.
 */
async function copyText(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const before = document.activeElement as HTMLElement | null;
		const field = document.createElement('textarea');
		field.value = text;
		field.readOnly = true;
		field.className = 'visually-hidden';
		// Ist ein Fenster offen, lässt sich außerhalb davon nichts markieren
		(document.querySelector('dialog[open]') ?? document.body).append(field);
		field.focus({ preventScroll: true });
		field.select();
		let ok = false;
		try {
			ok = document.execCommand('copy');
		} catch {
			// auch der alte Weg ist gesperrt
		}
		field.remove();
		before?.focus({ preventScroll: true });
		return ok;
	}
}

/** Knopf „Kopieren“ mit kurzer Rückmeldung. Mehrere Knöpfe auf einer Seite unterscheidet `key`. */
export class Copier {
	#result = $state<{ key: string; ok: boolean } | null>(null);
	#timer: ReturnType<typeof setTimeout> | undefined;

	async copy(text: string, key = ''): Promise<boolean> {
		const ok = await copyText(text);
		this.#result = { key, ok };
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => (this.#result = null), 2500);
		return ok;
	}

	/** Beschriftung: nach dem Kopieren kurz das Ergebnis, sonst `idle` */
	label(idle: string, key = ''): string {
		if (this.#result?.key !== key) return idle;
		return this.#result.ok ? t('share.copied') : t('share.copyFailed');
	}
}
