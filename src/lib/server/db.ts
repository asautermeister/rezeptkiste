import Database from 'better-sqlite3';
import fs from 'node:fs';
import { canonicalTags } from '#lib/tags.ts';
import { config } from './config.ts';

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
	// 7: Anmeldung über OpenID Connect (z. B. PocketID) – Kennung „sub“ des Anbieters
	`
	ALTER TABLE persons ADD COLUMN oidc_sub TEXT;
	CREATE UNIQUE INDEX persons_oidc_sub ON persons(oidc_sub) WHERE oidc_sub IS NOT NULL;
	`
];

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
