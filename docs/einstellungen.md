# Einstellungen, KI-Anbieter und Sprachen

[← Zurück zur Übersicht](../README.md)

## Einstellungen ändern

Fast alles lässt sich in der App unter *Verwaltung* ändern und wirkt sofort, ohne Neustart.
Werte von dort gehen den Umgebungsvariablen vor; bei jedem Feld steht, woher der Wert gerade kommt, und
„Zurücksetzen“ macht wieder die Umgebungsvariable gültig. API-Keys und Tokens werden verschlüsselt
gespeichert (Schlüssel aus `SESSION_SECRET`), das gemeinsame Passwort nur als Hash – ein Datenbank-Backup
allein verrät sie nicht. Nur in der Umgebung bleiben `ORIGIN`, `SESSION_SECRET`, `DATA_DIR`, `BACKUP_DIR`, die
Proxy-Einstellungen, `GEMINI_ENDPOINT` und `WEBIMPORT_ALLOW_PRIVATE`.

Unter *Funktionen* schaltest du ein, was ihr nutzen wollt (Backen, Restekiste, Würfeln, öffentliche Seite,
PocketID, Mealie, Wochenplan, Einkaufsliste, JSON-Datei, nächtliches Backup, Schnittstelle, MCP-Server). Die letzten sechs sind anfangs aus; die Einkaufsliste
entsteht aus dem Wochenplan und braucht ihn, der MCP-Server braucht die Schnittstelle. Ausgeschaltetes verschwindet aus Menüs und Knöpfen, die Einstellungen dazu werden
ausgeblendet; gespeicherte Daten bleiben. Per Umgebung z. B. `FEATURE_BACKEN=0` (siehe `.env.example`).

Der Wochenplan rechnet „heute“ in der Zeitzone des Servers – im Container meist UTC. Mit `TZ=Europe/Berlin`
in der `.env` beginnt der neue Tag um Mitternacht deutscher Zeit.

Wer sich ausgesperrt hat (z. B. mit falschen PocketID-Daten und „Nur über den Anbieter“), setzt
`SETTINGS_SAFE_MODE=1`: Dann gelten bis zum Entfernen nur die Umgebungsvariablen.

### Das Geheimnis `SESSION_SECRET`

Damit signiert die App die Anmelde-Cookies und verschlüsselt gespeicherte API-Keys. Am sichersten setzt du es selbst
in der `.env` (`openssl rand -base64 48`), dann liegt es getrennt von den Daten.

Fehlt es, erzeugt die App ab Version 1.6.0 beim ersten Start einen Zufallswert und legt ihn als `session-secret` im
Datenordner ab. Das ist bequem, aber wer den ganzen Datenordner kopiert, kann dann auch die API-Keys lesen. Welche
Variante gilt, steht unter *Verwaltung → System*.

- In Backups fehlt die Datei mit Absicht. Für einen Umzug auf einen anderen Rechner hebst du sie getrennt auf;
  ohne sie sind nur die in der App gespeicherten Schlüssel neu einzutragen, Rezepte und Konten bleiben.
- Späterer Wechsel zur eigenen Variable: den Inhalt der Datei als `SESSION_SECRET` in die `.env` übernehmen,
  neu starten und die Datei löschen. So bleiben alle angemeldet und die Schlüssel lesbar.

  ```bash
  docker compose exec app cat /data/session-secret
  ```

## Rezept-Erkennung und Datenschutz

Unter *Verwaltung → Rezept-Erkennung* fügst du mit „+ KI-Anbieter hinzufügen“ einen oder mehrere Anbieter hinzu,
wählst die Art (Google Gemini, Anthropic Claude, OpenAI, eigenes Modell) und bringst sie mit ↑/↓ in die gewünschte
Reihenfolge. Nr. 1 erkennt. Hat sie ihr Kontingent aufgebraucht, ist überlastet oder nicht erreichbar, übernimmt die
nächste – bei Gemini erst nach den Ausweichmodellen. Bei falschem Schlüssel oder Modell übernimmt niemand, damit der
Fehler auffällt. Dieselbe Art darf mehrfach vorkommen.

Neu einordnen, Zeiten schätzen und „Rezepte übersetzen“ laufen nur über Nr. 1, weil ein langsames Modell sonst stundenlang alles
andere aufhielte. Ist ein weiterer Anbieter schnell genug, gibst du ihn mit „Auch für Läufe über viele Rezepte“ dafür frei.

Alternativ über Umgebungsvariablen: ein Anbieter mit `EXTRACTOR` und dahinter eine Ausweich-KI mit
`FALLBACK_BASE_URL` und `FALLBACK_MODEL` (`FALLBACK_BATCH=1` gibt sie für Läufe über viele Rezepte frei). Beide erscheinen in der Verwaltung als Nr. 1 und Nr. 2. Sobald dort etwas
gespeichert wird, gilt die Liste aus der Verwaltung; Keys aus der Umgebung nutzt sie weiter.

| `EXTRACTOR` | Standardmodell | Key | Kosten |
|---|---|---|---|
| `gemini` (Standard) | `gemini-3.6-flash`, bei Überlastung oder aufgebrauchtem Kontingent Fallbacks | `GEMINI_API_KEY` | kostenlose Stufe mit Tageskontingent |
| `claude` | `claude-opus-5-5` | `ANTHROPIC_API_KEY` | ca. 5–8 Cent pro Seite |
| `openai` | – (`EXTRACTOR_MODEL` setzen) | `OPENAI_API_KEY`, ggf. `OPENAI_BASE_URL` | je nach Anbieter |
| `mock` | – | – | – |

`openai` spricht jede OpenAI-kompatible Schnittstelle: OpenAI selbst, Azure OpenAI
(`OPENAI_BASE_URL=https://<ressource>.openai.azure.com/openai/v1`, Modell = Deployment-Name) oder ein
lokales Modell, z. B. Ollama (`OPENAI_BASE_URL=http://<rechner>:11434/v1`, ohne Key). Das Modell muss
Bilder verstehen und strukturierte Ausgabe (JSON Schema) unterstützen. Microsoft Copilot selbst hat keine
solche Schnittstelle; die Modelle dahinter gibt es über Azure OpenAI.

**Was das Haus verlässt:** Beim Erkennen gehen die Rezeptfotos, PDFs bzw. der Text an den gewählten
KI-Anbieter, beim Neu-Einordnen und Übersetzen nur Rezepttexte. Sind mehrere KI-Anbieter eingerichtet, gehen bei einem
Ausfall dieselben Daten an den nächsten – läuft er im eigenen Netz (z. B. Ollama), verlässt dabei nichts das
Haus. Alles andere – Konten, Rezepte, Fotos – bleibt auf dem
eigenen Server; die App lädt keine Schriften, Skripte oder Tracker von außen. Bei der kostenlosen
Gemini-Stufe darf Google Eingaben zur Produktverbesserung nutzen; wer das nicht will, nimmt die bezahlte
Stufe, einen anderen Anbieter oder ein lokales Modell.

Ist das Tageskontingent aufgebraucht (z. B. beim Digitalisieren eines ganzen Kochbuchs), meldet die App
das; Rezepte mit Fehler lassen sich später per „Erneut erkennen“ nachholen.
Modell, Token-Verbrauch und Rohantwort jeder Erkennung stehen in der Tabelle `jobs`.

## Rezepte in mehreren Sprachen

`RECIPE_LANGUAGES` (Standard `de`, auch unter *Verwaltung → Sprachen*) legt fest, in
welchen Sprachen die Rezepte vorliegen – zur Wahl stehen Deutsch, Englisch, Französisch, Italienisch, Spanisch,
Niederländisch, Kroatisch/Bosnisch/Serbisch, Türkisch und Albanisch. Das Original bleibt immer erhalten und wird bearbeitet;
für jede weitere Sprache übersetzt die KI nach dem Erkennen und nach jeder Änderung im Hintergrund (nur der Text,
Mengen und Einheiten bleiben beim Original). Ändert sich das Original, wird die alte Übersetzung nicht mehr gezeigt,
bis die neue da ist. Ältere Rezepte übersetzt „Rezepte übersetzen“ unter *Verwaltung → Sprachen*. Jede Person wählt unter
*Mein Profil*, in welcher Sprache sie die Rezepte sieht; beim Rezept lässt sich umschalten. Die öffentliche Seite
zeigt die erste eingestellte Sprache. Ohne Einstellung bleibt alles auf Deutsch, ohne Übersetzungen; wer z. B.
Englisch dazu will, setzt `RECIPE_LANGUAGES=de,en` oder das Häkchen in den Einstellungen. Kosten: pro Rezept und
zusätzlicher Sprache eine KI-Anfrage.

## Oberfläche auf Deutsch oder Englisch

Menüs, Knöpfe und Meldungen gibt es auf Deutsch und Englisch – fest übersetzt, ohne KI. Jede Person wählt die
Sprache der Oberfläche unter *Mein Profil*, unabhängig von der Sprache der Rezepte. Für alle anderen (und die
Anmeldeseite) gilt `UI_LANGUAGE` (Standard `de`, auch unter *Verwaltung → Sprachen*). Das PDF
richtet sich nach der Sprache des Rezepts. Meldungen der KI und der Hintergrund-Jobs bleiben deutsch.
