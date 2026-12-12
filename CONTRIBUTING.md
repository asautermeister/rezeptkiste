# Mitmachen

Danke fürs Interesse! Die Rezeptkiste ist ein kleines Familienprojekt – Fehlerberichte, Ideen und
Pull Requests sind willkommen. Die Oberfläche ist Deutsch, Issues und PRs gern auf Deutsch oder Englisch.

## Lokal starten

```bash
npm install
DATA_DIR=./data APP_PASSWORD=test SESSION_SECRET=dev EXTRACTOR=mock npm run dev
```

`EXTRACTOR=mock` liefert ein Beispielrezept ohne API-Aufruf. Für echte Erkennung `GEMINI_API_KEY`
oder `EXTRACTOR=claude` mit `ANTHROPIC_API_KEY` setzen.

## Vor einem Pull Request

- `npm run check` und `npm run build` laufen sauber durch (macht auch die CI).
- Sichtbare Änderungen am Handy (ca. 375 px) und am Rechner ansehen, hell und dunkel; Screenshots in den PR.
- Keine externen Ressourcen einbinden – die Content-Security-Policy (`vite.config.ts`) erlaubt nur `self`.
- Datenbank-Änderungen als neue Migration am Ende der Liste in `src/lib/server/db.ts`.
- Kleine, thematisch zusammenhängende PRs sind leichter zu prüfen als große.

## Aufbau

- `src/routes/` – Seiten und Server-Actions (SvelteKit)
- `src/lib/server/` – Datenbank, Jobs, Fotos, PDF, Rezept-Erkennung (`extractor/`)
- `src/lib/` – gemeinsame Logik: Einheiten, Zeiten, Kategorien (`tags.ts`), Restekiste
- `KONZEPT.md` – Entscheidungen und Ausbaustufen

## Releases (für Maintainer)

1. Version per PR erhöhen: `npm version minor --no-git-tag-version` (bzw. `patch`/`major`), committen, mergen.
2. Auf `main` taggen und pushen:

   ```bash
   git fetch origin && git tag v1.2.3 origin/main && git push origin v1.2.3
   ```

3. Den Rest machen die Actions: `release.yml` prüft, dass der Tag zur Version in `package.json` passt, und
   legt den GitHub-Release mit Notizen aus den gemergten PRs an (gruppiert nach den Labels `enhancement`,
   `bug`, `documentation`; `intern` wird ausgelassen). `image.yml` baut das Image `:1.2.3`, `:1.2`, `:1`
   und `:latest`. Tags mit Zusatz (`v1.3.0-rc.1`) werden Vorab-Releases und ändern `:latest` nicht.

Mit Beiträgen stimmst du zu, dass sie unter der [Apache License 2.0](LICENSE) stehen.
