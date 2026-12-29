import crypto from 'node:crypto';
import { getAccount, hashPassword, randomChars, type Account } from './accounts.ts';
import { db } from './db.ts';

/**
 * Ersteinrichtung: Solange es noch keine einzige Person gibt (frische Installation), führt jede Seite
 * zu /einrichtung. Dort legt man mit einem Einmal-Code aus dem Container-Log den ersten Admin an.
 * Bestehende Installationen (mit Personen oder Rezepten) sehen die Einrichtung nie.
 */

let done = false;

export function needsSetup() {
	if (done) return false;
	const n = (db().prepare('SELECT (SELECT COUNT(*) FROM persons) + (SELECT COUNT(*) FROM recipes) AS n').get() as { n: number }).n;
	if (n > 0) done = true;
	return !done;
}

/** Nach dem Einspielen eines Backups neu prüfen. */
export function resetSetupState() {
	done = false;
}

let code: string | null = null;

/** Einmal-Code für die Einrichtung (nur im Speicher; nach einem Neustart gibt es einen neuen). */
export function setupCode() {
	code ??= randomChars(8).replace(/^(.{4})/, '$1-');
	return code;
}

export function checkSetupCode(input: string) {
	const a = crypto.createHash('sha256').update(input.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest();
	const b = crypto.createHash('sha256').update(setupCode().replace('-', '')).digest();
	return crypto.timingSafeEqual(a, b);
}

/** Ersten Admin anlegen – nur, solange es wirklich noch niemanden gibt (auch bei gleichzeitigen Anfragen). */
export async function createFirstAdmin(name: string, pw: string): Promise<{ account?: Account; error?: string }> {
	const clean = name.trim().replace(/\s+/g, ' ');
	if (!clean) return { error: 'Bitte gib deinen Namen ein.' };
	if (clean.length > 40) return { error: 'Der Name ist zu lang (max. 40 Zeichen).' };
	const hash = await hashPassword(pw);
	const id = db().transaction(() => {
		if ((db().prepare('SELECT COUNT(*) AS n FROM persons').get() as { n: number }).n > 0) return null;
		return (db().prepare(`INSERT INTO persons (name, password_hash, role) VALUES (?, ?, 'admin') RETURNING id`).get(clean, hash) as { id: number }).id;
	})();
	if (id === null) return { error: 'Die Einrichtung ist schon abgeschlossen.' };
	done = true;
	code = null;
	return { account: getAccount(id)! };
}
