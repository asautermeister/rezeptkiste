# MCP-Server

[← Zurück zur Übersicht](../README.md)

Über das Model Context Protocol (MCP) kann eine KI auf deinem Rechner, z. B. Claude Code, in der Rezeptkiste nachsehen.
Zum Beispiel: „Welche Brote habe ich mit Übernachtgare?“ oder „Schlag mir vier Abendessen vor, nichts von letzter Woche“.
Sie kann **nur lesen**. Einplanen und Rezepte anlegen geht weiterhin nur in der App.

## Einrichten

1. Unter *Verwaltung → Funktionen* zuerst *Schnittstelle für andere Programme*, dann *MCP-Server für KI-Programme*
   einschalten (oder `FEATURE_API=1` und `FEATURE_MCP=1`)
2. Unter *Verwaltung → Schnittstelle* ein eigenes Token anlegen, mit dem Bereich *Alle Rezepte* und, wenn du magst, *Wochenplan*
3. Das KI-Programm verbinden. In Claude Code, mit deiner Adresse und deinem Token:

```bash
claude mcp add --transport http rezeptkiste https://rezepte.example.org/api/mcp --header "Authorization: Bearer rezeptkiste_…"
```

Andere Programme brauchen dieselben Angaben: Transport „Streamable HTTP“, die Adresse `/api/mcp` und den Kopf `Authorization`.
Programme, die sich nur per OAuth anmelden können, gehen nicht. Der Rechner muss die Rezeptkiste erreichen, im Heimnetz genügt.

## Werkzeuge

| Werkzeug | Inhalt | Bereich |
|---|---|---|
| `search_recipes` | Rezepte suchen: Wörter, Gang, Kategorien, höchste Dauer (Vorbereitung und Garen) | *Alle Rezepte* |
| `get_recipe` | ein Rezept mit Zutaten, Schritten und Notizen | *Alle Rezepte* |
| `get_meal_plan` | Wochenplan, höchstens 92 Tage, auch vergangene | *Wochenplan* |

Fehlt in einem Rezept die Zeit für Vorbereitung oder Garen, bekommt die KI die geschätzte
[Gesamtzeit](funktionen.md#zeiten) und erfährt, dass es eine Schätzung ist.

Die KI sieht nur Werkzeuge, deren Bereich das Token lesen darf. Den Wochenplan gibt es nur, wenn die Funktion eingeschaltet ist.

## Datenschutz und Sicherheit

- **Was die KI abruft, geht an ihren Anbieter**, auch die Notizen am Rezept.
- Wer ein Rezept erfasst hat und von wem es stammt, ist nicht dabei, ebenso keine Fotos und kein Ausgangstext.
  Namen in Titeln, Beschreibungen, Schritten und Notizen („Omas Apfelkuchen“) sieht die KI.
- **Rezepte aus dem Netz können Text enthalten, der die KI steuern soll.** Hier kann sie dadurch nichts ändern oder löschen.
  Hat sie aber noch andere Werkzeuge, z. B. für Dateien oder E-Mails, lies mit, bevor du ihr dort etwas erlaubst.
- Das Token steht danach in den Einstellungen des KI-Programms. Behandle es wie ein Passwort; Widerrufen wirkt sofort.
- Schutz, Fehler und Grenzen sind dieselben wie bei der [Schnittstelle](schnittstelle.md#sicherheit), z. B. höchstens
  120 Anfragen pro Minute. Eine Anfrage darf höchstens 64 KB groß sein.
