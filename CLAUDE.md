# Rezeptkiste – Hinweise für KI-Assistenten

Familien-Rezeptbuch zum Selbsthosten (SvelteKit + Svelte 5, SQLite, Gemini/Claude zur Rezept-Erkennung).
Oberfläche, Code-Kommentare und Commit-Nachrichten sind Deutsch. Siehe auch [CONTRIBUTING.md](CONTRIBUTING.md).

## Git

- **Nie direkt auf `main` pushen.** Jede Änderung: Branch vom aktuellen `main`, committen, pushen,
  Pull Request öffnen. Beschreiben, was sich geändert hat und wie es geprüft wurde, bei sichtbaren
  Änderungen mit Screenshots.
- Keine Geheimnisse, Domains oder persönlichen Server-Details ins Repo – die gehören in `.env`
  bzw. `compose.override.yaml` (beide nicht in git).

## Prüfen

- `npm run check` und `npm run build` müssen sauber durchlaufen.
- Oberfläche mit Playwright bei 375 und 1280 px ansehen; keine Konsolenfehler (strenge CSP!).
- Ohne API-Key mit `EXTRACTOR=mock` testen.

## Konventionen

- Datenbank-Änderungen nur als neue Migration in `src/lib/server/db.ts` (nie alte ändern).
- Keine externen Ressourcen (Schriften, Skripte, CDNs) – die CSP erlaubt nur `self`.
