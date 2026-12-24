/** Bereiche, die sich pro Zugriffstoken freigeben lassen – sie heißen wie die Funktionen in features.ts. Nur lesen. */
export const API_SCOPES = ['wochenplan', 'einkaufsliste', 'backen'] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export const isApiScope = (v: string): v is ApiScope => (API_SCOPES as readonly string[]).includes(v);
