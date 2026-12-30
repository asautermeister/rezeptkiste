import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { DEFAULT_THEME, type ColorMode, type Theme } from '#lib/themes.ts';
import { config } from './config.ts';
import { db } from './db.ts';

/**
 * Minimale Benutzerverwaltung: Personen mit eigenem Passwort, Rollen Admin/Mitglied,
 * Einladungen und Passwort-Reset per Einmal-Code (wird per Link geteilt, kein Mailserver nötig).
 * Übergangsweise funktioniert das gemeinsame Passwort weiter (abschaltbar in der Verwaltung) –
 * aber nur für Namen, die noch kein eigenes Passwort haben.
 */

export type Role = 'admin' | 'member';

export interface Account {
	id: number;
	name: string;
	role: Role;
	disabled: number;
	session_version: number;
	password_hash: string | null;
	/** Farbvariante und Hell/Dunkel; NULL = Standard */
	theme: string | null;
	color_mode: string | null;
	/** gewünschte Sprache der Rezepte; NULL = erste eingestellte Sprache */
	lang: string | null;
	/** Sprache der Oberfläche (de/en); NULL = Standard der Installation */
	ui_lang: string | null;
	/** Kennung beim OpenID-Connect-Anbieter (PocketID), falls verknüpft */
	oidc_sub: string | null;
	last_seen_at: string | null;
	created_at: string;
}

/** Eigener Zugang: Passwort oder verknüpftes PocketID-Konto (nicht nur das gemeinsame Passwort). */
export const hasOwnLogin = (a: Pick<Account, 'password_hash' | 'oidc_sub'>) => !!a.password_hash || !!a.oidc_sub;

export const MIN_PASSWORD = 8;
export const INVITE_DAYS = 7;
export const RESET_DAYS = 2;

// ---------------------------------------------------------------------------
// Passwörter (scrypt, in Node eingebaut)

const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, len: number, opts: crypto.ScryptOptions) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(pw: string) {
	const salt = crypto.randomBytes(16);
	const hash = await scrypt(pw.normalize('NFC'), salt, 32, SCRYPT);
	return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export async function verifyPassword(pw: string, stored: string) {
	const [algo, n, r, p, salt, hash] = stored.split('$');
	if (algo !== 'scrypt' || !hash) return false;
	const expected = Buffer.from(hash, 'base64url');
	const actual = await scrypt(pw.normalize('NFC'), Buffer.from(salt, 'base64url'), expected.length, {
		N: Number(n),
		r: Number(r),
		p: Number(p),
		maxmem: SCRYPT.maxmem
	});
	return crypto.timingSafeEqual(actual, expected);
}

/** Damit ein falscher Name nicht schneller abgelehnt wird als ein falsches Passwort. */
const DUMMY_HASH = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

export function passwordProblem(pw: string, confirm: string): string | null {
	if (pw.length < MIN_PASSWORD) return `Das Passwort braucht mindestens ${MIN_PASSWORD} Zeichen.`;
	if (pw.length > 200) return 'Das Passwort ist zu lang.';
	if (pw !== confirm) return 'Die beiden Passwörter stimmen nicht überein.';
	return null;
}

// ---------------------------------------------------------------------------
// Personen

const SELECT = `SELECT id, name, role, disabled, session_version, password_hash, oidc_sub, theme, color_mode, lang, ui_lang, last_seen_at, created_at FROM persons`;

export function getAccount(id: number) {
	return db().prepare(`${SELECT} WHERE id = ?`).get(id) as Account | undefined;
}

export function findAccount(name: string) {
	return db().prepare(`${SELECT} WHERE name = ?`).get(name.trim()) as Account | undefined;
}

export function listAccounts() {
	return db()
		.prepare(
			`SELECT p.id, p.name, p.role, p.disabled, p.last_seen_at, p.created_at, (p.password_hash IS NOT NULL OR p.oidc_sub IS NOT NULL) AS has_password, p.oidc_sub IS NOT NULL AS has_oidc,
				(SELECT COUNT(*) FROM recipes r WHERE r.created_by_id = p.id) AS recipes
			 FROM persons p ORDER BY p.disabled, p.name COLLATE NOCASE`
		)
		.all() as {
		id: number;
		name: string;
		role: Role;
		disabled: number;
		last_seen_at: string | null;
		created_at: string;
		/** eigener Zugang (Passwort oder PocketID) */
		has_password: number;
		has_oidc: number;
		recipes: number;
	}[];
}

export function touchLastSeen(id: number) {
	db().prepare(`UPDATE persons SET last_seen_at = datetime('now') WHERE id = ?`).run(id);
}

function adminCount() {
	return (db().prepare(`SELECT COUNT(*) AS n FROM persons WHERE role = 'admin' AND disabled = 0 AND (password_hash IS NOT NULL OR oidc_sub IS NOT NULL)`).get() as { n: number }).n;
}

/**
 * Passwort setzen (Einladung, Reset, Profil). Meldet alle anderen Geräte ab.
 * Das erste Konto mit Passwort wird Admin, damit es immer jemanden gibt, der verwalten kann.
 */
export async function setPassword(id: number, pw: string) {
	const hash = await hashPassword(pw);
	db().transaction(() => {
		const makeAdmin = adminCount() === 0;
		db()
			.prepare(
				`UPDATE persons SET password_hash = ?, session_version = session_version + 1,
				 role = CASE WHEN ? THEN 'admin' ELSE role END WHERE id = ?`
			)
			.run(hash, makeAdmin ? 1 : 0, id);
	})();
	return getAccount(id)!;
}

/** Leerraum im Namen aufräumen und prüfen, ob er vorhanden und nicht zu lang ist. */
export function cleanName(name: string): { clean: string; error?: string } {
	const clean = name.trim().replace(/\s+/g, ' ');
	if (!clean) return { clean, error: 'Bitte gib deinen Namen ein.' };
	if (clean.length > 40) return { clean, error: 'Der Name ist zu lang (max. 40 Zeichen).' };
	return { clean };
}

/** Neue Person oder bestehende ohne Passwort (alter Name aus der Zeit mit gemeinsamem Passwort). */
export function claimName(name: string): { account?: Account; error?: string } {
	const { clean, error } = cleanName(name);
	if (error) return { error };
	const existing = findAccount(clean);
	if (existing) {
		if (hasOwnLogin(existing) || existing.disabled) return { error: `„${existing.name}“ ist schon vergeben. Bitte einen anderen Namen wählen.` };
		return { account: existing };
	}
	const row = db().prepare(`INSERT INTO persons (name) VALUES (?) RETURNING id`).get(clean) as { id: number };
	return { account: getAccount(row.id)! };
}

/** Darstellung speichern (nur bekannte Werte, sonst Standard). */
export function setAppearance(id: number, theme: Theme, mode: ColorMode) {
	db()
		.prepare('UPDATE persons SET theme = ?, color_mode = ? WHERE id = ?')
		.run(theme === DEFAULT_THEME ? null : theme, mode === 'auto' ? null : mode, id);
}

/** Sprache der Rezepte speichern; null = Standard (erste eingestellte Sprache). */
export function setLanguage(id: number, lang: string | null) {
	db().prepare('UPDATE persons SET lang = ? WHERE id = ?').run(lang, id);
}

/** Sprache der Oberfläche speichern; null = Standard der Installation. */
export function setUiLanguage(id: number, lang: string | null) {
	db().prepare('UPDATE persons SET ui_lang = ? WHERE id = ?').run(lang, id);
}

export function renameAccount(id: number, name: string): string | null {
	const { clean, error } = cleanName(name);
	if (!clean) return 'Der Name darf nicht leer sein.';
	if (error) return error;
	const other = findAccount(clean);
	if (other && other.id !== id) return `„${other.name}“ gibt es schon.`;
	db().transaction(() => {
		db().prepare('UPDATE persons SET name = ? WHERE id = ?').run(clean, id);
		// Anzeigenamen in den Rezepten mitziehen
		db().prepare('UPDATE recipes SET created_by = ? WHERE created_by_id = ?').run(clean, id);
		db().prepare('UPDATE recipes SET updated_by = ? WHERE updated_by_id = ?').run(clean, id);
	})();
	return null;
}

export function setRole(id: number, role: Role): string | null {
	const a = getAccount(id);
	if (!a) return 'Person nicht gefunden.';
	if (role === 'member' && a.role === 'admin' && adminCount() <= 1) return 'Es muss mindestens einen Admin geben.';
	db().prepare('UPDATE persons SET role = ? WHERE id = ?').run(role, id);
	return null;
}

export function setDisabled(id: number, disabled: boolean): string | null {
	const a = getAccount(id);
	if (!a) return 'Person nicht gefunden.';
	if (disabled && a.role === 'admin' && adminCount() <= 1) return 'Der letzte Admin kann nicht gesperrt werden.';
	// gesperrt: alle Sitzungen sofort ungültig
	db().prepare('UPDATE persons SET disabled = ?, session_version = session_version + 1 WHERE id = ?').run(disabled ? 1 : 0, id);
	return null;
}

/** Alle anderen Geräte abmelden (Sitzungs-Version hochzählen). */
export function bumpSessions(id: number) {
	db().prepare('UPDATE persons SET session_version = session_version + 1 WHERE id = ?').run(id);
	return getAccount(id)!;
}

// ---------------------------------------------------------------------------
// Einladungen und Reset-Codes

// ohne leicht verwechselbare Zeichen (0/O, 1/I/L)
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Zufällige Zeichen für Codes; randomInt verteilt gleichmäßig (Zufallsbyte modulo 31 täte das nicht). */
export function randomChars(length: number) {
	return Array.from({ length }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
}

function newCode() {
	const c = randomChars(10);
	return `${c.slice(0, 5)}-${c.slice(5, 10)}`;
}

export function normalizeCode(code: string) {
	const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
	return c.length === 10 ? `${c.slice(0, 5)}-${c.slice(5)}` : c;
}

const hashCode = (code: string) => crypto.createHash('sha256').update(normalizeCode(code)).digest('hex');

export type InviteKind = 'invite' | 'reset';

export interface Invite {
	id: number;
	kind: InviteKind;
	name: string | null;
	person_id: number | null;
	person_name: string | null;
	created_by_id: number | null;
	created_by: string | null;
	created_at: string;
	expires_at: string;
	used_at: string | null;
	used_by: string | null;
	revoked_at: string | null;
}

const INVITE_SELECT = `
	SELECT i.id, i.kind, i.name, i.person_id, p.name AS person_name, i.created_by_id, c.name AS created_by,
		i.created_at, i.expires_at, i.used_at, u.name AS used_by, i.revoked_at
	FROM invites i
	LEFT JOIN persons p ON p.id = i.person_id
	LEFT JOIN persons c ON c.id = i.created_by_id
	LEFT JOIN persons u ON u.id = i.used_by_id`;

/** Erzeugt einen Code; der Klartext wird nur hier zurückgegeben, gespeichert ist nur der Hash. */
export function createInvite(opts: { kind: InviteKind; createdBy: number; name?: string | null; personId?: number | null }) {
	const code = newCode();
	const days = opts.kind === 'reset' ? RESET_DAYS : INVITE_DAYS;
	if (opts.kind === 'reset' && opts.personId) {
		// ältere, noch offene Reset-Codes derselben Person verfallen
		db()
			.prepare(`UPDATE invites SET revoked_at = datetime('now') WHERE kind = 'reset' AND person_id = ? AND used_at IS NULL AND revoked_at IS NULL`)
			.run(opts.personId);
	}
	const { id } = db()
		.prepare(
			`INSERT INTO invites (code_hash, kind, name, person_id, created_by_id, expires_at)
			 VALUES (?, ?, ?, ?, ?, datetime('now', ?)) RETURNING id`
		)
		.get(hashCode(code), opts.kind, opts.name?.trim() || null, opts.personId ?? null, opts.createdBy, `+${days} days`) as { id: number };
	return { id, code };
}

/** Gültiger (unbenutzter, nicht abgelaufener, nicht zurückgezogener) Code. */
export function findOpenInvite(code: string) {
	return db()
		.prepare(
			`${INVITE_SELECT} WHERE i.code_hash = ? AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > datetime('now')`
		)
		.get(hashCode(code)) as Invite | undefined;
}

export function listInvites(opts: { createdBy?: number } = {}) {
	const where = opts.createdBy ? 'WHERE i.created_by_id = ?' : '';
	return db()
		.prepare(`${INVITE_SELECT} ${where} ORDER BY i.id DESC LIMIT 50`)
		.all(...(opts.createdBy ? [opts.createdBy] : [])) as Invite[];
}

export function revokeInvite(id: number, by: { id: number; role: Role }) {
	db()
		.prepare(
			`UPDATE invites SET revoked_at = datetime('now')
			 WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND (created_by_id = ? OR ? = 'admin')`
		)
		.run(id, by.id, by.role);
}

export function inviteStatus(i: Invite): 'offen' | 'eingelöst' | 'zurückgezogen' | 'abgelaufen' {
	if (i.used_at) return 'eingelöst';
	if (i.revoked_at) return 'zurückgezogen';
	if (new Date(i.expires_at + 'Z') < new Date()) return 'abgelaufen';
	return 'offen';
}

/**
 * Code einlösen: Person anlegen/übernehmen (Einladung) bzw. festlegen (Reset), Passwort setzen.
 * Alles oder nichts – der Code wird erst verbraucht, wenn das Konto steht.
 */
export async function redeemInvite(code: string, name: string, pw: string): Promise<{ account?: Account; error?: string }> {
	const invite = findOpenInvite(code);
	if (!invite) return { error: 'Dieser Code ist ungültig, abgelaufen oder schon benutzt.' };
	let account: Account | undefined;
	if (invite.kind === 'reset' || invite.person_id) {
		account = invite.person_id ? getAccount(invite.person_id) : undefined;
		if (!account || account.disabled) return { error: 'Dieser Zugang ist gesperrt.' };
		if (invite.kind === 'invite') {
			// Einladungen übernehmen nur Namen ohne eigenen Zugang – auch kein PocketID-Konto
			if (hasOwnLogin(account)) return { error: `„${account.name}“ hat schon ein Konto.` };
			// Ein Admin-Konto nur, wenn ein Admin eingeladen hat (Rolle beim Einlösen geprüft)
			const by = invite.created_by_id ? getAccount(invite.created_by_id) : undefined;
			if (account.role === 'admin' && by?.role !== 'admin') return { error: 'Dieser Code ist ungültig, abgelaufen oder schon benutzt.' };
		}
	} else {
		const claimed = claimName(name);
		if (claimed.error) return { error: claimed.error };
		account = claimed.account!;
	}
	// Code zuerst als benutzt markieren (verhindert doppeltes Einlösen bei gleichzeitigen Anfragen)
	const taken = db()
		.prepare(`UPDATE invites SET used_at = datetime('now'), used_by_id = ? WHERE id = ? AND used_at IS NULL`)
		.run(account.id, invite.id);
	if (taken.changes !== 1) return { error: 'Dieser Code wurde gerade schon benutzt.' };
	return { account: await setPassword(account.id, pw) };
}

// ---------------------------------------------------------------------------
// Anmeldung

/**
 * Name + Passwort prüfen. Eigenes Passwort hat Vorrang; das gemeinsame Passwort gilt nur
 * (solange erlaubt) für Namen ohne eigenes Passwort.
 */
export async function authenticate(
	name: string,
	pw: string,
	checkShared: (pw: string) => boolean
): Promise<{ account?: Account; error?: string }> {
	const account = findAccount(name);
	if (account?.password_hash) {
		const ok = await verifyPassword(pw, account.password_hash);
		if (!ok) return { error: 'Name oder Passwort stimmt nicht.' };
		if (account.disabled) return { error: 'Dieser Zugang ist gesperrt.' };
		return { account };
	}
	await verifyPassword(pw, DUMMY_HASH); // gleiche Antwortzeit
	const shared = config.appPassword;
	const sharedOk = shared?.startsWith('scrypt$') ? await verifyPassword(pw, shared) : checkShared(pw);
	if (!sharedLoginEnabled() || !sharedOk) return { error: 'Name oder Passwort stimmt nicht.' };
	// Mit PocketID verknüpfte Namen gehören ihrem Konto – nicht über das gemeinsame Passwort erreichbar
	if (account?.oidc_sub) return { error: 'Name oder Passwort stimmt nicht.' };
	if (account?.disabled) return { error: 'Dieser Zugang ist gesperrt.' };
	const claimed = account ? { account } : claimName(name);
	if (claimed.error) return { error: claimed.error };
	return { account: claimed.account };
}

// ---------------------------------------------------------------------------
// Anmeldung über OpenID Connect (PocketID)

export function findAccountByOidc(sub: string) {
	return db().prepare(`${SELECT} WHERE oidc_sub = ?`).get(sub) as Account | undefined;
}

/** Bestehendes Konto mit dem Anbieter-Konto verknüpfen. */
export function linkOidc(id: number, sub: string): string | null {
	const other = findAccountByOidc(sub);
	if (other && other.id !== id) return `Dieses Konto ist schon mit „${other.name}“ verknüpft.`;
	db().transaction(() => {
		const makeAdmin = adminCount() === 0;
		db()
			.prepare(`UPDATE persons SET oidc_sub = ?, role = CASE WHEN ? THEN 'admin' ELSE role END WHERE id = ?`)
			.run(sub, makeAdmin ? 1 : 0, id);
	})();
	return null;
}

/** Verknüpfung lösen – nur mit eigenem Passwort, sonst käme die Person nicht mehr hinein. */
export function unlinkOidc(id: number): string | null {
	const a = getAccount(id);
	if (!a?.password_hash) return 'Lege zuerst ein eigenes Passwort fest, sonst kannst du dich nicht mehr anmelden.';
	db().prepare('UPDATE persons SET oidc_sub = NULL WHERE id = ?').run(id);
	return null;
}

/**
 * Neues Konto bei der ersten Anmeldung über den Anbieter. Ist der Name schon vergeben, wird
 * nummeriert („Anna 2“) – bestehende Konten übernimmt man nur bewusst über „Verknüpfen“ im Profil.
 */
export function createOidcAccount(sub: string, name: string | null): Account {
	const base = (name ?? '').trim().replace(/\s+/g, ' ').slice(0, 36) || 'Neues Mitglied';
	return db().transaction(() => {
		let clean = base;
		for (let i = 2; findAccount(clean); i++) clean = `${base} ${i}`;
		const makeAdmin = adminCount() === 0;
		const row = db()
			.prepare(`INSERT INTO persons (name, oidc_sub, role) VALUES (?, ?, ?) RETURNING id`)
			.get(clean, sub, makeAdmin ? 'admin' : 'member') as { id: number };
		return getAccount(row.id)!;
	})();
}

// ---------------------------------------------------------------------------
// Einstellungen

export function getSetting(key: string) {
	return (db().prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value;
}

export function setSetting(key: string, value: string) {
	db().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

/** Gemeinsames Familien-Passwort noch erlaubt? (Standard: ja, bis ein Admin es abschaltet) */
export function sharedLoginEnabled() {
	if (config.oidc?.only || !config.appPassword) return false;
	return getSetting('shared_login') !== 'off';
}
