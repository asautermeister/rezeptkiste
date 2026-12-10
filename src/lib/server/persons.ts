import { db } from './db.ts';

/**
 * Personen sind vorerst nur Anzeigenamen aus dem Login. Später werden daraus Benutzerkonten;
 * Rezepte verweisen schon jetzt per ID auf die Person, die sie erfasst bzw. zuletzt bearbeitet hat.
 */
export interface Person {
	id: number;
	name: string;
}

/** Legt die Person bei Bedarf an (Groß-/Kleinschreibung egal) und gibt ihre ID zurück. */
export function personId(name: string): number {
	const row = db()
		.prepare(
			`INSERT INTO persons (name) VALUES (?) ON CONFLICT(name) DO UPDATE SET name = persons.name RETURNING id`
		)
		.get(name.trim()) as { id: number };
	return row.id;
}
