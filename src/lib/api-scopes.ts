/**
 * Bereiche, die sich pro Zugriffstoken freigeben lassen. Nur lesen.
 * Sie heißen wie die Funktionen in features.ts und gelten nur, solange diese an sind – außer „status“, das es immer gibt.
 */
export const API_SCOPES = ['wochenplan', 'einkaufsliste', 'backen', 'wuerfeln', 'status'] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export const isApiScope = (v: string): v is ApiScope => (API_SCOPES as readonly string[]).includes(v);
