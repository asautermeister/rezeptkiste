/**
 * Was sich in der Verwaltung unter „Einstellungen“ ändern lässt. Die Schlüssel heißen wie die
 * Umgebungsvariablen; dieselbe Liste dient auch als Schrittfolge der Ersteinrichtung.
 * Nur in der Umgebung bleiben: DATA_DIR, BACKUP_DIR, SESSION_SECRET, ORIGIN, ADDRESS_HEADER/XFF_DEPTH,
 * GEMINI_ENDPOINT und WEBIMPORT_ALLOW_PRIVATE (Schutz vor Zugriffen ins interne Netz).
 */

import { LANGUAGES } from './languages.ts';

export type FieldType = 'text' | 'url' | 'number' | 'time' | 'bool' | 'select' | 'multi' | 'secret' | 'password';

export interface SettingField {
	key: string;
	label: string;
	help?: string;
	/** Weiterführender Link unter dem Feld (z. B. wo es den API-Key gibt) */
	link?: { href: string; label: string };
	type: FieldType;
	options?: { value: string; label: string }[];
	placeholder?: string;
	/** Anzeige, wenn nichts gesetzt ist */
	fallback?: string;
	/** Nur zeigen, wenn ein anderes Feld einen dieser Werte hat */
	when?: { key: string; is: string[] };
	/** Schalter (bool): Standard, wenn nichts gespeichert ist */
	defaultOn?: boolean;
	/** Schalter (bool): standardmäßig an, sobald eine dieser Einstellungen gesetzt ist */
	defaultFrom?: string[];
}

export interface SettingSection {
	id: string;
	title: string;
	intro: string;
	/** Abschnitt nur zeigen, wenn dieser Schalter (Abschnitt „Funktionen“) an ist */
	feature?: string;
	fields: SettingField[];
}

export const SETTING_SECTIONS: SettingSection[] = [
	{
		id: 'funktionen',
		title: 'Funktionen',
		intro:
			'Schalte ein, was ihr nutzen wollt. Ausgeschaltete Funktionen verschwinden aus Menüs und Knöpfen, ihre Einstellungen werden ausgeblendet. Gespeicherte Daten bleiben erhalten.',
		fields: [
			{ key: 'FEATURE_BACKEN', label: 'Brot backen', help: 'Backvorgänge mit Phasen und Weckern, Backbuch mit Fotos.', type: 'bool', defaultOn: true },
			{ key: 'FEATURE_RESTE', label: 'Restekiste', help: 'Rezepte finden, die zu den Zutaten passen, die noch da sind.', type: 'bool', defaultOn: true },
			{ key: 'FEATURE_WUERFELN', label: 'Würfeln', help: 'Auf der Startseite zufällige Rezepte vorschlagen lassen.', type: 'bool', defaultOn: true },
			{ key: 'PUBLIC_RECIPES', label: 'Öffentliche Rezeptseite', help: 'Freigegebene Rezepte ohne Anmeldung unter /oeffentlich lesbar, mit Knopf „Öffentlich teilen“ am Rezept.', type: 'bool' },
			{
				key: 'FEATURE_POCKETID',
				label: 'Anmeldung über PocketID',
				help: 'Anmelden über einen OpenID-Connect-Anbieter, z. B. mit Passkey.',
				type: 'bool',
				defaultFrom: ['OIDC_ISSUER']
			},
			{
				key: 'FEATURE_MEALIE',
				label: 'Rezepte aus Mealie übernehmen',
				help: 'Rezepte aus einer bestehenden Mealie-Installation importieren.',
				type: 'bool',
				defaultFrom: ['MEALIE_URL']
			},
			{ key: 'FEATURE_WOCHENPLAN', label: 'Wochenplan', help: 'Rezepte für die Woche planen, mit Zutaten pro Tag.', type: 'bool', defaultOn: false },
			{
				key: 'FEATURE_EINKAUFSLISTE',
				label: 'Einkaufsliste',
				help: 'Zutaten aus Wochenplan oder Rezepten als Einkaufsliste speichern, teilen oder an andere Apps senden.',
				type: 'bool',
				defaultOn: false,
				when: { key: 'FEATURE_WOCHENPLAN', is: ['1'] }
			},
			{
				key: 'FEATURE_JSON',
				label: 'Rezepte als JSON-Datei',
				help: 'Rezepte in einem festen Format importieren und exportieren, mit Vorlage. Zu finden unter „Daten & Backup“.',
				type: 'bool',
				defaultOn: false
			},
			{
				key: 'FEATURE_NACHTBACKUP',
				label: 'Nächtliches Backup in der App',
				help: 'Die App sichert jede Nacht selbst. Nicht nötig, wenn der Container „backup“ aus der Compose-Datei läuft.',
				type: 'bool',
				defaultOn: false
			},
			{
				key: 'FEATURE_API',
				label: 'Schnittstelle für andere Programme',
				help: 'Andere Programme, z. B. Home Assistant, dürfen mit einem Zugriffstoken lesen: Wochenplan, Einkaufsliste, Rezeptvorschlag, Status, laufende Backvorgänge und Koch-Timer, die beiden letzten von allen Personen mit Namen. Tokens verwaltest du unter „Schnittstelle“.',
				type: 'bool',
				defaultOn: false
			},
			{
				key: 'FEATURE_MCP',
				label: 'MCP-Server für KI-Programme',
				help: 'Eine KI am Rechner, z. B. Claude Code, darf mit einem Zugriffstoken Rezepte suchen und lesen, auf Wunsch auch den Wochenplan. Was sie abruft, geht an den Anbieter dieser KI.',
				type: 'bool',
				defaultOn: false,
				when: { key: 'FEATURE_API', is: ['1'] }
			}
		]
	},
	{
		id: 'erkennung',
		title: 'Rezept-Erkennung',
		intro:
			'Fotos, PDFs und Webseiten liest eine KI und macht daraus Rezepte mit Zutaten und Schritten. Dafür braucht es einen API-Key eines Anbieters oder ein eigenes Modell. Ohne KI kannst du Rezepte trotzdem von Hand anlegen und bearbeiten.',
		// eigene Liste statt einzelner Felder: AiProviders.svelte und server/ai-providers.ts
		fields: []
	},
	{
		id: 'sprachen',
		title: 'Sprachen',
		intro:
			'In welchen Sprachen die Rezepte vorliegen sollen. Das Original bleibt immer erhalten; für jede weitere Sprache übersetzt die KI im Hintergrund – nach dem Erkennen und nach jeder Änderung. Das kostet pro Rezept und Sprache eine Anfrage. Fehlt bei älteren Rezepten eine Übersetzung, holst du sie auf dieser Seite mit einem Klick nach. Jede Person wählt unter „Mein Profil“, in welcher Sprache sie die Rezepte sieht.',
		fields: [
			{
				key: 'RECIPE_LANGUAGES',
				label: 'Sprachen der Rezepte',
				type: 'multi',
				options: LANGUAGES.map((l) => ({ value: l.code, label: l.label })),
				fallback: 'de',
				help: 'Die erste ausgewählte Sprache (in der Reihenfolge der Liste) gilt für alle, die noch nichts gewählt haben, und für die öffentliche Seite.'
			},
			{
				key: 'UI_LANGUAGE',
				label: 'Sprache der Oberfläche',
				type: 'select',
				options: [
					{ value: 'de', label: 'Deutsch' },
					{ value: 'en', label: 'English' }
				],
				fallback: 'de',
				help: 'Für die Anmeldeseite, die öffentliche Seite und alle, die unter „Mein Profil“ nichts gewählt haben. Kostet nichts – Menüs und Knöpfe sind fest übersetzt.'
			}
		]
	},
	{
		id: 'anmeldung',
		title: 'Anmeldung',
		intro:
			'Jede Person hat am besten ein eigenes Konto – Einladungen verschickst du unter „Jemanden einladen“. Für den Anfang kann die Familie auch ein gemeinsames Passwort nutzen: Damit meldet man sich mit seinem Namen an, bis man ein eigenes Passwort festlegt.',
		fields: [
			{
				key: 'APP_PASSWORD',
				label: 'Gemeinsames Familien-Passwort',
				type: 'password',
				help: 'Leer lassen, wenn sich alle nur mit eigenem Konto anmelden sollen.'
			},
			{
				key: 'SESSION_DAYS',
				label: 'Angemeldet bleiben (Tage)',
				type: 'number',
				fallback: '180'
			}
		]
	},
	{
		id: 'pocketid',
		feature: 'FEATURE_POCKETID',
		title: 'Anmeldung über PocketID',
		intro:
			'Statt mit Passwort können sich alle über einen OpenID-Connect-Anbieter wie PocketID anmelden (z. B. per Passkey). Lege dort einen Client an und trage die Rückruf-Adresse unten ein. Danach verknüpft jede Person ihr Konto unter „Mein Profil“.',
		fields: [
			{ key: 'OIDC_ISSUER', label: 'Adresse des Anbieters', type: 'url', placeholder: 'https://id.example.org' },
			{ key: 'OIDC_CLIENT_ID', label: 'Client-ID', type: 'text' },
			{ key: 'OIDC_CLIENT_SECRET', label: 'Client-Secret', type: 'secret', help: 'Leer bei einem öffentlichen Client (nur PKCE).' },
			{ key: 'OIDC_LABEL', label: 'Name auf dem Knopf', type: 'text', fallback: 'PocketID' },
			{ key: 'OIDC_SCOPES', label: 'Scopes', type: 'text', fallback: 'openid profile email' },
			{
				key: 'OIDC_AUTO_CREATE',
				label: 'Neue Konten automatisch anlegen',
				type: 'bool',
				help: 'Wer sich beim Anbieter anmelden darf, bekommt hier beim ersten Mal ein Konto. Sonst nur vorher verknüpfte Konten.'
			},
			{
				key: 'OIDC_ONLY',
				label: 'Nur noch über den Anbieter anmelden',
				type: 'bool',
				help: 'Anmeldeseite wird übersprungen; Passwörter, gemeinsames Passwort und Einladungen sind aus. Geht nur, wenn dein eigenes Konto schon verknüpft ist.'
			}
		]
	},
	{
		id: 'oeffentlich',
		feature: 'PUBLIC_RECIPES',
		title: 'Öffentliche Rezeptseite',
		intro:
			'Freigegebene Rezepte sind ohne Anmeldung unter /oeffentlich lesbar – als schlichte Seite zum Teilen und Drucken, ohne Bearbeiten und ohne Namen der Familienmitglieder. Suchmaschinen bleiben draußen, aber wer den Link kennt, kann alle öffentlichen Rezepte lesen.',
		fields: [
			{
				key: 'PUBLIC_SCOPE',
				label: 'Welche Rezepte?',
				help: 'Einzeln freigeben können alle Personen, mit „Öffentlich teilen“ am Rezept.',
				type: 'select',
				options: [
					{ value: '', label: 'Nur freigegebene' },
					{ value: 'alle', label: 'Alle, auch künftige und noch ungeprüfte' }
				]
			},
			{
				key: 'PUBLIC_PHOTOS',
				label: 'Fotos zeigen',
				type: 'select',
				options: [
					{ value: '', label: 'Keine Fotos' },
					{ value: '1', label: 'Fotos vom fertigen Gericht' },
					{ value: 'alle', label: 'Alle Fotos, auch die der Vorlagen' }
				]
			}
		]
	},
	{
		id: 'mealie',
		feature: 'FEATURE_MEALIE',
		title: 'Rezepte aus Mealie',
		intro:
			'Wer schon Rezepte in Mealie hat, kann sie in der Verwaltung mit einem Klick übernehmen. Dafür braucht es die Adresse und ein API-Token (in Mealie unter Profil → API-Tokens). Mealie bleibt dabei unverändert.',
		fields: [
			{ key: 'MEALIE_URL', label: 'Mealie-Adresse', type: 'url', placeholder: 'https://mealie.example.org' },
			{ key: 'MEALIE_TOKEN', label: 'API-Token', type: 'secret' }
		]
	},
	{
		id: 'nachtbackup',
		feature: 'FEATURE_NACHTBACKUP',
		title: 'Nächtliches Backup',
		intro:
			'Einmal am Tag sichert die App Datenbank und neue Fotos auf dem Server. Verpasste Läufe holt sie nach. Die Stände stehen unter „Daten & Backup“ zum Herunterladen.',
		fields: [
			{ key: 'BACKUP_TIME', label: 'Uhrzeit', help: 'In der Zeitzone des Servers, im Container meist UTC (Variable TZ).', type: 'time', fallback: '03:30' },
			{ key: 'BACKUP_KEEP_DAYS', label: 'Aufheben (Tage)', help: 'Ältere Stände der Datenbank werden gelöscht, Fotos bleiben.', type: 'number', placeholder: '30' }
		]
	}
];

export const SETTING_FIELDS = SETTING_SECTIONS.flatMap((s) => s.fields);
