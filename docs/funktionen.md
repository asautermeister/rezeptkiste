# Funktionen im Detail

[← Zurück zur Übersicht](../README.md)

Ein- und ausschalten lässt sich alles, was nicht zum Rezeptbuch selbst gehört, unter *Verwaltung → Funktionen*.
Ausgeschaltetes verschwindet aus Menüs und Knöpfen, gespeicherte Daten bleiben.

## Rezepte erfassen

- **Fotos:** auch mehrere Seiten zu einem Rezept oder mehrere Rezepte auf einer Seite, bis zu 10 Fotos à 25 MB.
- **PDF:** per Upload oder Link, auch eingescannt, bis 12 MB und 50 Seiten.
- **Webseite oder Text:** Link einfügen bzw. teilen, oder den Rezepttext hineinkopieren.

**Teilen-Menü am Handy:** Auf Android die Rezeptkiste im Browser über „App installieren“ auf den Startbildschirm legen, dann
steht sie im Teilen-Menü anderer Apps.

Die KI liest Titel, Zutaten, Schritte, Zeiten und Kategorien aus. Danach steht das Rezept auf „zu prüfen“, bis jemand
es mit dem Original verglichen hat.

Rezepte bleiben in der Sprache der Vorlage, [Übersetzungen](einstellungen.md#rezepte-in-mehreren-sprachen) kommen getrennt
dazu. Unten beim Rezept zeigt **Importierte Fassung**, wie es ursprünglich hereinkam, auch wenn es danach bearbeitet
wurde. Bei Webseiten und eingefügtem Text ist der Ausgangstext dabei. Bei Rezepten, die schon vor dieser Funktion geprüft
waren, gibt es das nicht.

## Backen

Bei Back-Rezepten mit Zeitangaben in den Schritten gibt es den Knopf **🍞 Backen**. Dazu zählen der Gang
*Kuchen & Gebäck*, die Kategorien Brot & Brötchen, Hefeteig, Sauerteig, Kuchen, Torte und Plätzchen, Rezepte ohne Gang und
alles, was du schon einmal damit gebacken hast. Fehlt der Knopf, hilft z. B. die Kategorie „Hefeteig“ beim Bearbeiten. Jeder Schritt mit einer Zeit
wird eine Phase (z. B. Levain 10 Std., Stockgare 4 Std., Stückgare). Den Namen schlägt die App aus dem Schritt vor:
aus „Den Teig 60 Minuten gehen lassen“ wird „Gehen lassen“, aus „Stockgare: 4 Stunden …“ wird „Stockgare“. Name und Dauer
lassen sich vor dem Start für diesen Backvorgang anpassen, das Rezept bleibt unverändert. Phasen lassen sich weglassen. Auf der Startseite steht dann oben „Wird gerade gebacken“ mit der
Restzeit der laufenden Phase („fertig in 4:34 h · 21:05“). Ist die Zeit um, zeigt die Kachel und die Seite
des Backvorgangs einen Hinweis; mit „Weiter“ startet die nächste Phase. Mehrere Backvorgänge können
gleichzeitig laufen. Fotos (z. B. vom Glas mit dem Vorteig) und eine Notiz hängen am Backvorgang. Am Ende
kommt er ins **Backprotokoll** oder wird gelöscht. Jede Person sieht nur ihre eigenen Backvorgänge.

Laufende Backvorgänge stehen auch auf jeder Rezeptseite ganz oben, mit Phase und Restzeit. Ein Tipp wechselt dorthin.

Soll das Brot zu einer bestimmten Zeit fertig sein, wählst du vor dem Start **Fertig um …** mit Tag und Uhrzeit.
Die App rechnet zurück, wann du anfangen musst und wann jede Phase beginnt, oder sagt, wie viel Zeit fehlt.
Schritte ohne Zeitangabe (Kneten, Formen, Vorheizen) deckt ein Puffer vor jeder Phase ab, anfangs 10 Minuten.
Der Plan wird nur angezeigt, nicht gespeichert.

Eine Benachrichtigung aufs Handy gibt es nicht – die Rezeptkiste ist eine Webseite. Den Hinweis sieht man,
sobald man sie öffnet.

## Rezepte finden

Die Startseite hat Suche und Filter. Ab 20 Rezepten steht bei der Sortierung A–Z rechts eine **Buchstabenleiste**: antippen
oder mit dem Finger darüberfahren, und die Liste springt zum Buchstaben. Ä, Ö und Ü zählen als A, O und U, Ziffern stehen
unter #. Blasse Buchstaben haben kein Rezept. Im Querformat am Handy ist die Leiste ausgeblendet.

### Zeiten

Steht im Rezept keine Zeit für Vorbereitung oder Garen, schätzt die Erkennung die Gesamtzeit ohne Ruhezeit. Beim Rezept
steht dann „Gesamt ca. 40 Min.“, und der Filter „schnell (bis 30 Min.)“ und der Würfel rechnen damit. Ist beides
angegeben, zählt nur das. Für ältere, von Hand angelegte und aus Dateien übernommene Rezepte holt die KI das unter
*Verwaltung → Daten* auf Knopfdruck nach („Fehlende Zeiten“, nur Text, keine Fotos). Ohne Schätzung zählt wie bisher nur die
bekannte Zeit. Ändern geht beim Bearbeiten.

## Was koche ich heute?

Der Würfel auf der Startseite zieht ein zufälliges **Hauptgericht** (Filter: vegetarisch, bis 30 Min.).
Den Gang bestimmt die Erkennung bei neuen Rezepten; süße Hauptgerichte wie Kaiserschmarrn oder
Dampfnudeln zählen dazu, Pudding nicht. Für ältere Rezepte einmalig in der *Verwaltung*
„Rezepte neu einordnen“ (siehe [Kategorien](#kategorien)). Korrigieren geht beim Bearbeiten.

## Restekiste

„Ich habe noch Zucchini und Feta …“: Zutaten eintippen, und die Restekiste zeigt passende Rezepte aus eurer Sammlung,
die besten zuerst, samt dem, was noch fehlt. Auf Wunsch gelten Grundzutaten wie Salz, Öl und Mehl als vorhanden.

## Wochenplan und Einkaufsliste

Beides ist anfangs aus und wird unter *Verwaltung → Funktionen* eingeschaltet. Im **Wochenplan** plant ihr bis zu sechs
Rezepte pro Tag, mit eigener Portionenzahl. Die **Einkaufsliste** entsteht daraus oder direkt aus
einem oder mehreren Rezepten (Knopf *Auf die Einkaufsliste* beim Rezept): Zeitraum oder Rezepte wählen, abhaken, was schon
da ist, und den Rest als neue Liste speichern, auf eine vorhandene setzen, teilen, kopieren oder als Datei herunterladen
([Austauschformat](zutatenliste.md)).

## Öffentliche Rezeptseite

Mit `PUBLIC_RECIPES=1` (oder unter *Verwaltung → Funktionen*) bekommt jedes Rezept den Knopf **Öffentlich teilen**.
Er gibt das Rezept nach einer Rückfrage frei und öffnet am Handy gleich das Teilen-Menü, sonst das Fenster mit QR-Code.
Danach stehen statt des Knopfs zwei Symbole da: 🌍 öffnet die öffentliche Seite, das QR-Symbol zeigt den **QR-Code** zum
Scannen, dazu Link, Teilen-Menü und „Nicht mehr teilen“. Der Code entsteht im Browser und enthält die Adresse, unter der
du die Rezeptkiste gerade geöffnet hast. Ist das eine interne Adresse, klappt er nur im eigenen Netz.
Freigeben und zurücknehmen dürfen alle Personen. Was freigegeben ist, steht unter
*Verwaltung → Öffentliche Seite*. Mit `PUBLIC_SCOPE=alle` sind dagegen alle fertigen und noch ungeprüften Rezepte
öffentlich, auch künftige. War die Seite schon vor dieser Auswahl eingeschaltet, bleibt es beim Update bei „alle“.

Öffentliche Rezepte sind unter `/oeffentlich` ohne Anmeldung lesbar – als schlichtes HTML ohne JavaScript, mit Suche, Gang-Filter und Druckansicht. Bearbeiten geht dort nicht,
Namen der Familienmitglieder und Erkennungs-Rohtexte erscheinen nicht. Fotos nur, wenn `PUBLIC_PHOTOS` gesetzt ist:
`1` zeigt Fotos vom fertigen Gericht, `alle` auch die Fotos der Vorlagen (z. B. handgeschriebene Karten);
Originaldateien werden nie ausgeliefert. Suchmaschinen werden weiterhin per `X-Robots-Tag: noindex` ferngehalten –
wer den Link kennt, kann aber alle öffentlichen Rezepte lesen. Nach dem Zurücknehmen ist das Rezept sofort weg,
Fotos können Browser noch bis zu eine Stunde zwischengespeichert haben.

## Rezepte aus Mealie übernehmen

Wer schon Rezepte in [Mealie](https://mealie.io) hat: `MEALIE_URL` und `MEALIE_TOKEN` setzen (Token in Mealie
unter *Profil → API-Tokens*). In der *Verwaltung* holt „Rezepte aus Mealie übernehmen“ dann alle Rezepte samt
Bild – ohne KI, die Felder werden direkt übertragen. Einheiten werden zugeordnet, unbekannte bleiben als
Notiz an der Zutat. Die Rezepte stehen danach auf „zu prüfen“; Gang und Kategorien ordnet bei Bedarf
„Rezepte neu einordnen“ nach der festen Liste. Ein zweiter Abgleich holt nur neue Rezepte. Mealie bleibt
unverändert (nur lesender Zugriff). Welche Endpunkte und Felder genutzt werden, steht in
[docs/mealie-api.md](mealie-api.md).

## Rezepte als JSON-Datei

Rezepte in einem festen Format importieren und exportieren, mit Vorlage und Prüfung vor dem Übernehmen:
[Ablauf und Format](rezepte-json.md).

## Nächtliches Backup in der App

Die App sichert Datenbank und neue Fotos einmal am Tag selbst, ohne zweiten Container:
[Backup und Wiederherstellen](backup.md).

## Schnittstelle für andere Programme

Anfangs aus. Eingeschaltet legt ein Admin unter *Verwaltung → Schnittstelle* Zugriffstokens an, mit denen andere
Programme den Wochenplan, die neueste Einkaufsliste, einen Rezeptvorschlag, den Status, laufende Backvorgänge und Koch-Timer
lesen dürfen. Backvorgänge und Koch-Timer sind dabei die aller Personen, mit Namen. Mehr dazu, auch ein Beispiel für Home Assistant: [Schnittstelle](schnittstelle.md).

## MCP-Server für KI-Programme

Anfangs aus, braucht die Schnittstelle. Eine KI am Rechner, z. B. Claude Code, sucht und liest dann mit einem Zugriffstoken
Rezepte und auf Wunsch den Wochenplan. Ändern kann sie nichts. [Einrichten und Datenschutz](mcp.md).

## Kategorien

Kategorien kommen aus einer festen Liste in Gruppen – Ernährung, Küche, Hauptzutat, Art & Zubereitung,
Anlass & Saison (`src/lib/tags.ts`, mit Synonymen: „BBQ“ wird „Grillen“, „Cookies“ wird „Plätzchen“).
Der Gang ist ein eigenes Feld, „schnell“ ergibt sich aus den Zeiten; beides ist keine Kategorie.
Freie Schlagwörter („Omas Liebling“) bleiben möglich und stehen im Filter unter „Weitere“.

Neue Rezepte bekommen Gang und Kategorien bei der Erkennung. Ältere ordnet die KI auf Knopfdruck in der
*Verwaltung* neu ein („Rezepte neu einordnen“, nur Text, keine Fotos); freie Schlagwörter und ein schon
gesetzter Gang bleiben dabei. Ändert sich die Liste wesentlich, `TAG_VERSION` erhöhen – dann bietet die
Verwaltung die Neu-Einordnung wieder an.
