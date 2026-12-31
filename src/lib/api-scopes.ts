/**
 * Bereiche, die sich pro Zugriffstoken freigeben lassen. Nur lesen.
 * Sie heißen wie die Funktionen in features.ts und gelten nur, solange diese an sind.
 * „kochen“ (Koch-Timer) und „status“ gehören zu keiner Funktion, die gibt es immer.
 * „rezepte“ (alle Rezepte mit Zutaten und Schritten) gibt es nur über den MCP-Server.
 */
export const API_SCOPES = ['wochenplan', 'einkaufsliste', 'backen', 'kochen', 'wuerfeln', 'status', 'rezepte'] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export const isApiScope = (v: string): v is ApiScope => (API_SCOPES as readonly string[]).includes(v);
