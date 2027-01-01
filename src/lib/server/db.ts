import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { canonicalTags } from '#lib/tags.ts';
import { config } from './config.ts';
import { contentHash } from './content-hash.ts';

/** Kategorien aller Rezepte über die feste Liste vereinheitlichen (Synonyme, Gang-Wörter weg). */
function normalizeAllTags(db: Database.Database) {
	const recipes = db.prepare('SELECT DISTINCT recipe_id FROM recipe_tags').pluck().all() as number[];
	const get = db.prepare('SELECT t.key FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id WHERE rt.recipe_id = ?').pluck();
	const del = db.prepare('DELETE FROM recipe_tags WHERE recipe_id = ?');
	const ins = db.prepare('INSERT INTO tags (key) VALUES (?) ON CONFLICT(key) DO UPDATE SET key = excluded.key RETURNING id');
	const link = db.prepare('INSERT OR IGNORE INTO recipe_tags (recipe_id, tag_id) VALUES (?, ?)');
	for (const id of recipes) {
		const tags = canonicalTags(get.all(id) as string[]);
		del.run(id);
		for (const t of tags) link.run(id, (ins.get(t) as { id: number }).id);
	}
	db.prepare('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM recipe_tags)').run();
}

const migrations: (string | ((db: Database.Database) => void))[] = [
	`
	CREATE TABLE cookbooks (
		id INTEGER PRIMARY KEY,
		title TEXT NOT NULL,
		author TEXT,
		year INTEGER,
		notes TEXT,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE photos (
		id INTEGER PRIMARY KEY,
		sha256 TEXT NOT NULL UNIQUE,
		file TEXT NOT NULL,
		mime TEXT NOT NULL,
		width INTEGER,
		height INTEGER,
		kind TEXT NOT NULL DEFAULT 'original',
		cookbook_id INTEGER REFERENCES cookbooks(id),
		page TEXT,
		uploaded_by TEXT,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE recipes (
		id INTEGER PRIMARY KEY,
		status TEXT NOT NULL DEFAULT 'processing',
		error TEXT,
		original_lang TEXT NOT NULL DEFAULT 'de',
		servings_qty REAL,
		servings_unit TEXT,
		prep_min INTEGER,
		cook_min INTEGER,
		rest_min INTEGER,
		cookbook_id INTEGER REFERENCES cookbooks(id),
		source_text TEXT,
		created_by TEXT,
		updated_by TEXT,
		created_at TEXT NOT NULL DEFAULT (datetime('now')),
		updated_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE recipe_photos (
		recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		photo_id INTEGER NOT NULL REFERENCES photos(id),
		position INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (recipe_id, photo_id)
	);
	CREATE TABLE recipe_content (
		recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		lang TEXT NOT NULL,
		is_original INTEGER NOT NULL DEFAULT 1,
		title TEXT NOT NULL,
		description TEXT,
		ingredients TEXT NOT NULL DEFAULT '[]',
		steps TEXT NOT NULL DEFAULT '[]',
		notes TEXT,
		translated_by TEXT,
		source_hash TEXT,
		updated_at TEXT NOT NULL DEFAULT (datetime('now')),
		PRIMARY KEY (recipe_id, lang)
	);
	CREATE TABLE tags (id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE COLLATE NOCASE);
	CREATE TABLE tag_labels (
		tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
		lang TEXT NOT NULL,
		label TEXT NOT NULL,
		PRIMARY KEY (tag_id, lang)
	);
	CREATE TABLE recipe_tags (
		recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
		PRIMARY KEY (recipe_id, tag_id)
	);
	CREATE TABLE jobs (
		id INTEGER PRIMARY KEY,
		type TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'queued',
		recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
		payload TEXT NOT NULL DEFAULT '{}',
		provider TEXT,
		model TEXT,
		result TEXT,
		error TEXT,
		tokens_in INTEGER,
		tokens_out INTEGER,
		attempts INTEGER NOT NULL DEFAULT 0,
		created_at TEXT NOT NULL DEFAULT (datetime('now')),
		finished_at TEXT
	);
	CREATE INDEX jobs_status ON jobs(status);
	CREATE VIRTUAL TABLE recipe_fts USING fts5(
		title, body, recipe_id UNINDEXED, tokenize = 'unicode61 remove_diacritics 2'
	);
	`,
	// 2: Personen (Vorbereitung für Benutzerkonten), Herkunft „Rezept von“, Foto vom fertigen Gericht
	`
	CREATE TABLE persons (
		id INTEGER PRIMARY KEY,
		name TEXT NOT NULL UNIQUE COLLATE NOCASE,
		created_at TEXT NOT NULL DEFAULT (datetime('now')),
		last_seen_at TEXT
	);
	ALTER TABLE recipes ADD COLUMN origin TEXT;
	ALTER TABLE recipes ADD COLUMN created_by_id INTEGER REFERENCES persons(id);
	ALTER TABLE recipes ADD COLUMN updated_by_id INTEGER REFERENCES persons(id);
	ALTER TABLE recipes ADD COLUMN dish_photo_id INTEGER REFERENCES photos(id);
	INSERT OR IGNORE INTO persons (name)
		SELECT created_by FROM recipes WHERE created_by IS NOT NULL AND created_by <> ''
		UNION SELECT updated_by FROM recipes WHERE updated_by IS NOT NULL AND updated_by <> '';
	UPDATE recipes SET
		created_by_id = (SELECT id FROM persons p WHERE p.name = recipes.created_by),
		updated_by_id = (SELECT id FROM persons p WHERE p.name = recipes.updated_by);
	CREATE INDEX recipes_created_by_id ON recipes(created_by_id);
	CREATE INDEX recipes_origin ON recipes(origin COLLATE NOCASE);
	`,
	// 3: Link der Webseite, von der ein Rezept übernommen wurde
	`
	ALTER TABLE recipes ADD COLUMN source_url TEXT;
	`,
	// 4: Benutzerkonten – eigenes Passwort, Rollen, Einladungen/Reset-Codes, Einstellungen
	`
	ALTER TABLE persons ADD COLUMN password_hash TEXT;
	ALTER TABLE persons ADD COLUMN role TEXT NOT NULL DEFAULT 'member';
	ALTER TABLE persons ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE persons ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;
	CREATE TABLE invites (
		id INTEGER PRIMARY KEY,
		code_hash TEXT NOT NULL UNIQUE,
		kind TEXT NOT NULL DEFAULT 'invite',
		name TEXT,
		person_id INTEGER REFERENCES persons(id),
		created_by_id INTEGER REFERENCES persons(id),
		created_at TEXT NOT NULL DEFAULT (datetime('now')),
		expires_at TEXT NOT NULL,
		used_at TEXT,
		used_by_id INTEGER REFERENCES persons(id),
		revoked_at TEXT
	);
	CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
	`,
	// 5: Gang (Hauptgericht, Nachspeise …) für „Was koche ich heute?“
	`
	ALTER TABLE recipes ADD COLUMN course TEXT;
	CREATE INDEX recipes_course ON recipes(course);
	`,
	// 6: Kategorien in festen Gruppen – Synonyme zusammenführen; tags_version merkt, wer schon von der KI
	// nach der festen Liste eingeordnet wurde
	(db) => {
		db.exec('ALTER TABLE recipes ADD COLUMN tags_version INTEGER NOT NULL DEFAULT 0');
		normalizeAllTags(db);
	},
	// 7: Darstellung pro Person – Farbvariante und Hell/Dunkel (NULL = Standard)
	`
	ALTER TABLE persons ADD COLUMN theme TEXT;
	ALTER TABLE persons ADD COLUMN color_mode TEXT;
	`,
	// 8: Anmeldung über OpenID Connect (z. B. PocketID) – Kennung „sub“ des Anbieters
	`
	ALTER TABLE persons ADD COLUMN oidc_sub TEXT;
	CREATE UNIQUE INDEX persons_oidc_sub ON persons(oidc_sub) WHERE oidc_sub IS NOT NULL;
	`,
	// 9: Übernahme aus Mealie – welche Mealie-Rezepte schon da sind. Bleibt auch, wenn das Rezept hier
	// gelöscht wird, damit es beim nächsten Abgleich nicht wiederkommt.
	`
	CREATE TABLE mealie_imports (
		mealie_id TEXT PRIMARY KEY,
		recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
		imported_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	`,
	// 10: Rezepte in mehreren Sprachen – Sprache pro Person (NULL = erste eingestellte Sprache) und
	// Fingerabdruck der Originale, damit veraltete Übersetzungen erkannt werden
	(db) => {
		db.exec('ALTER TABLE persons ADD COLUMN lang TEXT');
		const rows = db
			.prepare('SELECT recipe_id, lang, title, description, ingredients, steps, notes FROM recipe_content WHERE is_original = 1')
			.all() as { recipe_id: number; lang: string; title: string; description: string | null; ingredients: string; steps: string; notes: string | null }[];
		const set = db.prepare('UPDATE recipe_content SET source_hash = ? WHERE recipe_id = ? AND lang = ?');
		for (const r of rows) set.run(contentHash(r), r.recipe_id, r.lang);
	},
	// 11: Backen – laufende Backvorgänge einer Person mit Phasen (aus den Schritten mit Zeitangabe),
	// Fotos (z. B. vom Vorteig-Glas) und optional als Backprotokoll aufgehoben. Zeiten in Millisekunden.
	`
	CREATE TABLE bakes (
		id INTEGER PRIMARY KEY,
		recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
		person_id INTEGER NOT NULL REFERENCES persons(id),
		title TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'running',
		note TEXT,
		started_at INTEGER NOT NULL,
		finished_at INTEGER
	);
	CREATE INDEX bakes_person ON bakes(person_id, status);
	CREATE TABLE bake_phases (
		bake_id INTEGER NOT NULL REFERENCES bakes(id) ON DELETE CASCADE,
		position INTEGER NOT NULL,
		step INTEGER,
		label TEXT NOT NULL,
		seconds INTEGER NOT NULL,
		started_at INTEGER,
		ends_at INTEGER,
		done_at INTEGER,
		PRIMARY KEY (bake_id, position)
	);
	CREATE TABLE bake_photos (
		bake_id INTEGER NOT NULL REFERENCES bakes(id) ON DELETE CASCADE,
		photo_id INTEGER NOT NULL REFERENCES photos(id),
		position INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (bake_id, photo_id)
	);
	`,
	// 12: Sprache der Oberfläche pro Person (de/en; NULL = Standard der Installation)
	`ALTER TABLE persons ADD COLUMN ui_lang TEXT;`,
	// 13: Wochenplan – gemeinsamer Plan des Haushalts, bis zu 6 Rezepte pro Tag (day = 'YYYY-MM-DD').
	// servings NULL = Portionen wie im Rezept. Gelöschte Rezepte verschwinden aus dem Plan.
	`
	CREATE TABLE plan_entries (
		id INTEGER PRIMARY KEY,
		day TEXT NOT NULL,
		position INTEGER NOT NULL DEFAULT 0,
		recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		servings REAL,
		added_by_id INTEGER REFERENCES persons(id),
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE INDEX plan_entries_day ON plan_entries(day, position);
	`,
	// 14: Einkaufslisten – aus der Zutatenliste des Wochenplans gespeichert (was zu Hause fehlt),
	// beim Einkaufen abhaken. Gemeinsam für den Haushalt wie der Wochenplan.
	`
	CREATE TABLE shopping_lists (
		id INTEGER PRIMARY KEY,
		title TEXT NOT NULL,
		from_day TEXT,
		to_day TEXT,
		created_by_id INTEGER REFERENCES persons(id),
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE shopping_items (
		id INTEGER PRIMARY KEY,
		list_id INTEGER NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
		position INTEGER NOT NULL DEFAULT 0,
		text TEXT NOT NULL,
		note TEXT,
		done INTEGER NOT NULL DEFAULT 0
	);
	CREATE INDEX shopping_items_list ON shopping_items(list_id, position);
	`,
	// 15: Schnittstelle /api/v1 – Zugriffstokens (nur als Hash) und feste Kennung dieser Installation
	(db) => {
		db.exec(`
			CREATE TABLE api_tokens (
				id INTEGER PRIMARY KEY AUTOINCREMENT, -- Nummern nie neu vergeben: eine veraltete Seite widerruft sonst das falsche
				name TEXT NOT NULL,
				hash TEXT NOT NULL UNIQUE,
				scopes TEXT NOT NULL, -- freigegebene Bereiche, mit Komma getrennt
				created_by_id INTEGER NOT NULL REFERENCES persons(id),
				created_at TEXT NOT NULL DEFAULT (datetime('now')),
				last_used_at TEXT
			);
		`);
		db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('installation_id', ?)`).run(crypto.randomUUID());
	},
	// 16: Fassung vom Import, unverändert neben dem Original – Bearbeiten überschreibt nur recipe_content.
	// Ungeprüfte Rezepte aus einem Import hat noch niemand gespeichert: deren Fassung lässt sich nachtragen.
	`
	CREATE TABLE recipe_imports (
		recipe_id INTEGER PRIMARY KEY REFERENCES recipes(id) ON DELETE CASCADE,
		lang TEXT NOT NULL,
		content TEXT NOT NULL, -- JSON: Titel, Beschreibung, Portionen, Zutaten, Schritte, Anmerkungen
		text TEXT, -- Text der Webseite bzw. eingefügter Text; bei Fotos und PDFs bleibt die Vorlage selbst
		imported_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	INSERT INTO recipe_imports (recipe_id, lang, content, text, imported_at)
	SELECT r.id, c.lang,
		json_object('title', c.title, 'description', c.description, 'servings_qty', r.servings_qty, 'servings_unit', r.servings_unit,
			'ingredients', json(c.ingredients), 'steps', json(c.steps), 'notes', c.notes),
		(SELECT COALESCE(json_extract(j.payload, '$.text'), json_extract(j.payload, '$.page.text'))
			FROM jobs j WHERE j.recipe_id = r.id AND j.type = 'import' ORDER BY j.id DESC LIMIT 1),
		c.updated_at
	FROM recipes r JOIN recipe_content c ON c.recipe_id = r.id AND c.is_original = 1
	WHERE r.status = 'review' AND (
		EXISTS (SELECT 1 FROM recipe_photos p WHERE p.recipe_id = r.id)
		OR EXISTS (SELECT 1 FROM jobs j WHERE j.recipe_id = r.id AND j.type = 'import')
		OR EXISTS (SELECT 1 FROM mealie_imports m WHERE m.recipe_id = r.id));
	`,
	// 17: Einzelne Rezepte öffentlich freigeben. Wer die öffentliche Seite schon nutzt, behält „alle Rezepte“;
	// überall sonst gilt „nur freigegebene“ (PUBLIC_SCOPE leer).
	(db) => {
		db.exec(`
			ALTER TABLE recipes ADD COLUMN public_at TEXT; -- NULL = nicht freigegeben
			ALTER TABLE recipes ADD COLUMN public_by_id INTEGER REFERENCES persons(id);
		`);
		const inUse = db.prepare('SELECT 1 FROM persons LIMIT 1').get();
		const row = db.prepare(`SELECT value FROM settings WHERE key = 'env:PUBLIC_RECIPES'`).get() as { value: string } | undefined;
		if (inUse && ['1', 'true'].includes(row?.value ?? process.env.PUBLIC_RECIPES ?? '')) {
			db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('env:PUBLIC_SCOPE', 'alle')`).run();
		}
	},
	// 18: Koch-Timer, von den Browsern gemeldet – nur für die Schnittstelle und nur, wenn ein Token sie lesen darf
	`
	CREATE TABLE cook_timers (
		id INTEGER PRIMARY KEY AUTOINCREMENT, -- nie neu vergeben: Home Assistant erkennt daran, was schon gemeldet ist
		person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
		key TEXT NOT NULL, -- Kennung aus dem Browser
		recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		step INTEGER NOT NULL,
		seconds INTEGER NOT NULL,
		started_at INTEGER NOT NULL,
		ends_at INTEGER NOT NULL,
		UNIQUE (person_id, key)
	);
	`,
	// 19: geschätzte Gesamtzeit ohne Ruhezeit; zählt nur, solange Vorbereitung oder Garen fehlt
	`ALTER TABLE recipes ADD COLUMN est_min INTEGER;`
];

/** Stand der Datenbank (user_version) und Zahl der Migrationen dieser Version */
export function schemaVersion() {
	return { current: db().pragma('user_version', { simple: true }) as number, latest: migrations.length };
}

function open() {
	fs.mkdirSync(config.dataDir, { recursive: true });
	const db = new Database(config.dbPath);
	db.pragma('journal_mode = WAL');
	db.pragma('foreign_keys = ON');
	db.pragma('busy_timeout = 5000');
	const version = db.pragma('user_version', { simple: true }) as number;
	for (let i = version; i < migrations.length; i++) {
		db.transaction(() => {
			const m = migrations[i];
			if (typeof m === 'string') db.exec(m);
			else m(db);
			db.pragma(`user_version = ${i + 1}`);
		})();
	}
	return db;
}

let instance: Database.Database | undefined;

export function db(): Database.Database {
	instance ??= open();
	return instance;
}

/** Datenbank-Version dieses Programmstands (Anzahl Migrationen) – ältere Backups werden beim Öffnen hochgezogen. */
export const SCHEMA_VERSION = migrations.length;

/** Verbindung schließen (Wiederherstellen eines Backups); der nächste db()-Aufruf öffnet neu. */
export function closeDb() {
	instance?.close();
	instance = undefined;
}
