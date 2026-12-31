import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';
import { looksLikePdf, MAX_PDF_BYTES } from './photos.ts';

/**
 * Rezepte von Webseiten übernehmen.
 * 1. Seite sicher abrufen (nur öffentliche Adressen, Größen- und Zeitlimit)
 * 2. Rezeptdaten auslesen: schema.org „Recipe“ (JSON-LD), sonst bereinigter Seitentext
 * 3. Den Text bringt danach die KI ins Rezeptformat (siehe jobs.ts)
 */

const USER_AGENT =
	'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Rezeptkiste/1.0';
const TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 5;

// Keine Anfragen ins Heimnetz, an den Server selbst oder an Cloud-Metadaten-Adressen.
const blocked = new net.BlockList();
for (const [net4, prefix] of [
	['0.0.0.0', 8],
	['10.0.0.0', 8],
	['100.64.0.0', 10],
	['127.0.0.0', 8],
	['169.254.0.0', 16],
	['172.16.0.0', 12],
	['192.0.0.0', 24],
	['192.168.0.0', 16],
	['198.18.0.0', 15],
	['224.0.0.0', 3]
] as const) {
	blocked.addSubnet(net4, prefix, 'ipv4');
}
for (const [net6, prefix] of [
	['::', 96], // ::, ::1 und veraltete IPv4-kompatible Adressen (::127.0.0.1)
	['::ffff:0:0:0', 96], // SIIT (IPv4-übersetzt)
	['64:ff9b:1::', 48], // NAT64 für lokale Netze (RFC 8215) – Lage der IPv4-Adresse nicht festgelegt
	['100::', 64], // Verwerfen
	['2001::', 32], // Teredo
	['2001:db8::', 32], // Dokumentation
	['fc00::', 7], // eindeutige lokale Adressen
	['fe80::', 10], // link-lokal
	['fec0::', 10], // site-lokal (veraltet)
	['ff00::', 8] // Multicast
] as const) {
	blocked.addSubnet(net6, prefix, 'ipv6');
}
// Kein eigener Eintrag für ::ffff:0:0/96: Node prüft IPv4-in-IPv6-Adressen ohnehin gegen die
// IPv4-Regeln, und ein solcher Eintrag würde jede IPv4-Adresse sperren.

/** IPv6-Adresse als acht 16-Bit-Blöcke (auch mit IPv4-Schreibweise am Ende, z. B. ::1.2.3.4). */
function ipv6Words(address: string): number[] {
	let a = address.split('%')[0].toLowerCase();
	const v4 = a.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
	if (v4) {
		const [p, q, r, s] = v4.slice(2).map(Number);
		a = `${v4[1]}${((p << 8) | q).toString(16)}:${((r << 8) | s).toString(16)}`;
	}
	const [head, tail] = a.split('::');
	const h = head ? head.split(':') : [];
	const t = tail ? tail.split(':') : [];
	const fill = tail === undefined ? 0 : 8 - h.length - t.length;
	return [...h, ...Array<string>(fill).fill('0'), ...t].map((x) => parseInt(x, 16));
}

/**
 * In IPv6 eingebettete IPv4-Adresse, die ein Übergang ins IPv4-Netz weiterleiten würde:
 * NAT64 (64:ff9b::/96, RFC 6052) und 6to4 (2002::/16). Sie wird nach den IPv4-Regeln geprüft,
 * damit z. B. 64:ff9b::7f00:1 (= 127.0.0.1) gesperrt ist, öffentliche Ziele über NAT64 aber gehen.
 */
function embeddedIPv4(address: string): string | null {
	const w = ipv6Words(address);
	const quad = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
	if (w[0] === 0x64 && w[1] === 0xff9b && w.slice(2, 6).every((x) => x === 0)) return quad(w[6], w[7]);
	if (w[0] === 0x2002) return quad(w[1], w[2]);
	return null;
}

function blockedAddress(address: string) {
	if (!net.isIPv6(address)) return blocked.check(address, 'ipv4');
	const v4 = embeddedIPv4(address);
	return v4 ? blocked.check(v4, 'ipv4') : blocked.check(address.split('%')[0], 'ipv6');
}

/** Nur für lokale Tests (Testseite auf localhost); in Produktion nie setzen. */
const allowPrivate = process.env.WEBIMPORT_ALLOW_PRIVATE === '1';

export class ImportError extends Error {}

function isBlocked(address: string) {
	if (allowPrivate) return false;
	return blockedAddress(address);
}

/**
 * DNS-Auflösung, die gesperrte Adressen verweigert. Wird direkt an http(s).request übergeben,
 * damit genau die geprüfte Adresse verbunden wird (kein Umweg über DNS-Rebinding).
 */
const safeLookup: net.LookupFunction = (hostname, options, callback) => {
	dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
		if (err) return callback(err, '', 4);
		const list = addresses as dns.LookupAddress[];
		const ok = list.filter((a) => !isBlocked(a.address));
		if (!ok.length) return callback(new ImportError(`${hostname} ist keine öffentliche Adresse.`), '', 4);
		if ((options as dns.LookupOptions).all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, ok);
		callback(null, ok[0].address, ok[0].family);
	});
};

export function parseUrl(input: string): URL {
	let url: URL;
	try {
		url = new URL(input.trim());
	} catch {
		throw new ImportError('Das ist keine gültige Internetadresse.');
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ImportError('Nur http- und https-Links gehen.');
	if (url.username || url.password) throw new ImportError('Links mit Zugangsdaten gehen nicht.');
	if (net.isIP(url.hostname.replace(/^\[|\]$/g, '')) && isBlocked(url.hostname.replace(/^\[|\]$/g, ''))) {
		throw new ImportError('Diese Adresse ist nicht öffentlich.');
	}
	url.hash = '';
	return url;
}

export interface Fetched {
	url: URL;
	contentType: string;
	body: Buffer;
}

function requestOnce(url: URL, maxBytes: number, accept: string): Promise<Fetched & { status: number; location?: string }> {
	return new Promise((resolve, reject) => {
		const mod = url.protocol === 'https:' ? https : http;
		const req = mod.request(
			url,
			{
				method: 'GET',
				lookup: safeLookup,
				timeout: TIMEOUT_MS,
				headers: {
					'User-Agent': USER_AGENT,
					Accept: accept,
					'Accept-Language': 'de-DE,de;q=0.9,en;q=0.5',
					'Accept-Encoding': 'gzip, deflate, br'
				}
			},
			(res) => {
				const status = res.statusCode ?? 0;
				if (status >= 300 && status < 400 && res.headers.location) {
					res.resume();
					return resolve({ status, location: res.headers.location, url, contentType: '', body: Buffer.alloc(0) });
				}
				const enc = String(res.headers['content-encoding'] ?? '').toLowerCase();
				const stream =
					enc === 'gzip' || enc === 'x-gzip'
						? res.pipe(zlib.createGunzip())
						: enc === 'br'
							? res.pipe(zlib.createBrotliDecompress())
							: enc === 'deflate'
								? res.pipe(zlib.createInflate())
								: res;
				const chunks: Buffer[] = [];
				let size = 0;
				stream.on('data', (c: Buffer) => {
					size += c.length;
					if (size > maxBytes) {
						req.destroy();
						reject(new ImportError('Die Seite ist zu groß.'));
						return;
					}
					chunks.push(c);
				});
				stream.on('end', () =>
					resolve({ status, url, contentType: String(res.headers['content-type'] ?? ''), body: Buffer.concat(chunks) })
				);
				stream.on('error', reject);
			}
		);
		req.on('timeout', () => req.destroy(new ImportError('Die Seite hat nicht rechtzeitig geantwortet.')));
		req.on('error', reject);
		req.end();
	});
}

/** Lädt eine öffentliche Adresse, folgt Weiterleitungen (jede wird erneut geprüft). */
export async function safeFetch(input: string | URL, opts: { maxBytes: number; accept: string }): Promise<Fetched> {
	let url = typeof input === 'string' ? parseUrl(input) : input;
	for (let i = 0; i <= MAX_REDIRECTS; i++) {
		let res;
		try {
			res = await requestOnce(url, opts.maxBytes, opts.accept);
		} catch (err) {
			if (err instanceof ImportError) throw err;
			const code = (err as NodeJS.ErrnoException).code;
			if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') throw new ImportError(`${url.hostname} wurde nicht gefunden.`);
			throw new ImportError(`Die Seite ist nicht erreichbar (${code ?? (err as Error).message}).`);
		}
		if (res.location) {
			url = parseUrl(new URL(res.location, url).href);
			continue;
		}
		if (res.status === 401 || res.status === 403) {
			throw new ImportError(`Die Seite lässt keinen automatischen Abruf zu (HTTP ${res.status}). Den Rezepttext kannst du von Hand einfügen.`);
		}
		if (res.status === 404 || res.status === 410) throw new ImportError('Die Seite gibt es nicht (mehr).');
		if (res.status < 200 || res.status >= 300) throw new ImportError(`Die Seite antwortet mit Fehler ${res.status}.`);
		return res;
	}
	throw new ImportError('Zu viele Weiterleitungen.');
}

// ---------------------------------------------------------------------------
// Auslesen

export interface WebRecipe {
	title: string | null;
	siteName: string | null;
	author: string | null;
	imageUrl: string | null;
	/** Text, den die KI ins Rezeptformat bringt */
	text: string;
	/** true, wenn schema.org-Rezeptdaten gefunden wurden (zuverlässiger als Seitentext) */
	structured: boolean;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '' };

export function decodeEntities(s: string) {
	return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
		if (e[0] === '#') {
			const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
			return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : m;
		}
		return ENTITIES[e.toLowerCase()] ?? m;
	});
}

/** HTML-Schnipsel (auch in JSON-LD-Texten) zu einfachem Text. */
function htmlToText(s: string) {
	return decodeEntities(
		s
			.replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
			.replace(/<br\s*\/?>/gi, '\n')
			.replace(/<\/(p|div|li|h[1-6]|tr|section|article|ul|ol)>/gi, '\n')
			.replace(/<li[^>]*>/gi, '- ')
			.replace(/<[^>]+>/g, ' ')
	)
		.replace(/[ \t ]+/g, ' ')
		.replace(/ *\n */g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

function str(v: unknown): string | null {
	if (typeof v === 'string') return htmlToText(v) || null;
	if (typeof v === 'number') return String(v);
	if (Array.isArray(v)) return v.map(str).filter(Boolean).join(', ') || null;
	if (v && typeof v === 'object' && 'name' in v) return str((v as { name: unknown }).name);
	return null;
}

function types(o: Record<string, unknown>): string[] {
	const t = o['@type'];
	return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === 'string');
}

/** Alle JSON-LD-Objekte der Seite, @graph und Arrays aufgelöst. */
function jsonLdObjects(html: string): Record<string, unknown>[] {
	const out: Record<string, unknown>[] = [];
	const visit = (v: unknown) => {
		if (Array.isArray(v)) return v.forEach(visit);
		if (v && typeof v === 'object') {
			const o = v as Record<string, unknown>;
			out.push(o);
			if (o['@graph']) visit(o['@graph']);
			if (o.mainEntity) visit(o.mainEntity);
		}
	};
	for (const m of html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
		const raw = m[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, '');
		try {
			visit(JSON.parse(raw));
		} catch {
			try {
				// manche Seiten haben Zeilenumbrüche/Steuerzeichen in Strings
				visit(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' ')));
			} catch {
				// unlesbar – ignorieren
			}
		}
	}
	return out;
}

/** ISO-8601-Dauer (PT1H30M) -> Minuten */
export function isoMinutes(v: unknown): number | null {
	if (typeof v !== 'string') return null;
	const m = /^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:\d+(?:\.\d+)?S)?)?$/i.exec(v.trim());
	if (!m) return null;
	const min = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
	return min > 0 ? Math.round(min) : null;
}

function imageOf(v: unknown): string | null {
	if (typeof v === 'string') return v;
	if (Array.isArray(v)) {
		for (const x of v) {
			const u = imageOf(x);
			if (u) return u;
		}
		return null;
	}
	if (v && typeof v === 'object') {
		const o = v as Record<string, unknown>;
		return imageOf(o.url ?? o.contentUrl ?? null);
	}
	return null;
}

function instructionLines(v: unknown, out: string[] = []): string[] {
	if (typeof v === 'string') {
		// manchmal ein einziger Textblock mit Zeilen
		htmlToText(v)
			.split(/\n+/)
			.map((l) => l.trim())
			.filter(Boolean)
			.forEach((l) => out.push(l));
	} else if (Array.isArray(v)) {
		v.forEach((x) => instructionLines(x, out));
	} else if (v && typeof v === 'object') {
		const o = v as Record<string, unknown>;
		if (types(o).includes('HowToSection')) {
			if (o.name) out.push(`## ${str(o.name)}`);
			instructionLines(o.itemListElement, out);
		} else if (o.text || o.name) {
			instructionLines(o.text ?? o.name, out);
		} else if (o.itemListElement) {
			instructionLines(o.itemListElement, out);
		}
	}
	return out;
}

/** Angabe aus den Meta-Tags (Vorschau für andere Programme); Anführungszeichen und Apostrophe im Text gehören dazu. */
function meta(html: string, prop: string): string | null {
	for (const [tag] of html.matchAll(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
		const attr: Record<string, string> = {};
		for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attr[m[1].toLowerCase()] ??= m[2] ?? m[3];
		if ((attr.property ?? attr.name)?.toLowerCase() !== prop) continue;
		const v = attr.content && decodeEntities(attr.content).trim();
		if (v) return v;
	}
	return null;
}

/** Hauptinhalt als Text, falls die Seite keine Rezeptdaten mitliefert. */
function pageText(html: string) {
	let body = /<main[\s\S]*?<\/main>/i.exec(html)?.[0] ?? /<article[\s\S]*?<\/article>/i.exec(html)?.[0];
	body ??= /<body[\s\S]*<\/body>/i.exec(html)?.[0] ?? html;
	body = body.replace(/<(nav|header|footer|aside|form|button|iframe)[\s\S]*?<\/\1>/gi, ' ');
	return htmlToText(body).slice(0, 25_000);
}

/** Beiträge und Reels: Das Rezept steht in der Beschreibung, der Seitentext ist nur das Gerüst der App. */
export const isInstagram = (url: string | URL | null) => !!url && /(^|\.)instagram\.com$/i.test(new URL(url).hostname);

export const INSTAGRAM_HINT =
	'Instagram hat zu diesem Beitrag kein Rezept herausgegeben. Mach in Instagram einen Screenshot der ganzen Beschreibung und wähle ihn hier unter „Vom Foto oder PDF“ aus.';

/** Beschreibung aus den Vorschau-Angaben. Sie steht je nach Beitrag im einen oder anderen Feld, manchmal gekürzt – die längste zählt. */
function parseInstagram(html: string, imageUrl: string | null): WebRecipe {
	const title = meta(html, 'og:title') ?? '';
	const texts = [title, meta(html, 'og:description') ?? '', meta(html, 'description') ?? ''];
	return {
		title: null,
		siteName: 'Instagram',
		// „Name on Instagram: "…"“, je nach Sprache auch „auf“
		author: /^(.{1,80}?) (?:on|auf) Instagram\b/.exec(title)?.[1] ?? null,
		imageUrl,
		text: `Beschreibung eines Instagram-Beitrags:\n${texts.reduce((a, b) => (b.length > a.length ? b : a))}`,
		structured: false
	};
}

export function parseRecipePage(html: string, pageUrl: URL): WebRecipe {
	const objects = jsonLdObjects(html);
	const recipe = objects.find((o) => types(o).includes('Recipe'));
	const siteName =
		meta(html, 'og:site_name') ??
		str(objects.find((o) => types(o).includes('WebSite') || types(o).includes('Organization'))?.name) ??
		pageUrl.hostname.replace(/^www\./, '');
	const abs = (u: string | null) => {
		if (!u) return null;
		try {
			const r = new URL(u, pageUrl);
			return r.protocol === 'https:' || r.protocol === 'http:' ? r.href : null;
		} catch {
			return null;
		}
	};

	if (isInstagram(pageUrl)) return parseInstagram(html, abs(meta(html, 'og:image')));

	if (recipe) {
		const author = recipe.author as unknown;
		const authors = (Array.isArray(author) ? author : [author]).filter(Boolean) as Record<string, unknown>[];
		const person = authors.find((a) => typeof a === 'object' && types(a).includes('Person'));
		const lines: string[] = [];
		const add = (label: string, v: unknown) => {
			const s = typeof v === 'string' || typeof v === 'number' || Array.isArray(v) ? str(v) : null;
			if (s) lines.push(`${label}: ${s}`);
		};
		add('Titel', recipe.name);
		add('Beschreibung', recipe.description);
		add('Portionen', recipe.recipeYield);
		for (const [label, key] of [
			['Vorbereitungszeit (Min.)', 'prepTime'],
			['Koch-/Backzeit (Min.)', 'cookTime'],
			['Gesamtzeit (Min.)', 'totalTime']
		] as const) {
			const m = isoMinutes(recipe[key]);
			if (m) lines.push(`${label}: ${m}`);
		}
		add('Kategorie', recipe.recipeCategory);
		add('Küche', recipe.recipeCuisine);
		add('Stichwörter', recipe.keywords);
		if (person) add('Autor', person.name);
		const ingredients = ((Array.isArray(recipe.recipeIngredient) ? recipe.recipeIngredient : recipe.ingredients) ?? []) as unknown[];
		lines.push('', 'Zutaten:');
		for (const i of ingredients) {
			const s = str(i);
			if (s) lines.push(`- ${s}`);
		}
		lines.push('', 'Zubereitung:');
		let n = 0;
		for (const l of instructionLines(recipe.recipeInstructions)) {
			lines.push(l.startsWith('## ') ? l : `${++n}. ${l}`);
		}
		const text = lines.join('\n');
		// Manche Seiten liefern Zutaten, aber die Schritte nur im Seitentext
		const thin = n === 0 || ingredients.length === 0;
		return {
			title: str(recipe.name),
			siteName,
			author: person ? str(person.name) : null,
			imageUrl: abs(imageOf(recipe.image) ?? meta(html, 'og:image')),
			text: thin ? `${text}\n\n--- Seitentext ---\n${pageText(html).slice(0, 15_000)}` : text,
			structured: true
		};
	}

	const description = meta(html, 'og:description') ?? meta(html, 'description');
	const title = meta(html, 'og:title') ?? (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? null);
	return {
		title: title ? htmlToText(title) : null,
		siteName,
		author: null,
		imageUrl: abs(meta(html, 'og:image')),
		text: `Titel: ${title ? htmlToText(title) : '?'}\n${description ? `Beschreibung: ${description}\n` : ''}\n${pageText(html)}`,
		structured: false
	};
}

/**
 * Der Link führt auf ein PDF statt auf eine Webseite. Kein Fehler: Der Aufrufer legt es als
 * Vorlage an und lässt es wie ein hochgeladenes PDF erkennen.
 */
export class PdfLink extends Error {
	constructor(
		readonly file: File,
		readonly url: string
	) {
		super('Der Link führt auf ein PDF-Dokument.');
	}
}

/** Geteilte Instagram-Links tragen eine Kennung dessen, der geteilt hat (igsh) – weder abrufen noch speichern. */
function withoutQuery(url: string) {
	const u = new URL(url);
	u.search = '';
	return u.href;
}

/** Seite laden und auslesen. Bei einem PDF wird `PdfLink` geworfen. */
export async function loadRecipePage(url: string): Promise<WebRecipe & { url: string }> {
	const instagram = isInstagram(url);
	const res = await safeFetch(instagram ? withoutQuery(url) : url, {
		maxBytes: MAX_PDF_BYTES,
		accept: 'text/html,application/xhtml+xml;q=0.9,application/pdf;q=0.8,*/*;q=0.5'
	}).catch((err) => {
		// Abgelehnt (401, 403, 429): Kopieren geht in der Instagram-App nicht, ein Screenshot schon
		if (instagram && err instanceof ImportError && /HTTP|Fehler/.test(err.message)) throw new ImportError(INSTAGRAM_HINT);
		throw err;
	});
	// Statt des Beitrags kommt die Anmeldung
	if (instagram && (!isInstagram(res.url) || res.url.pathname.startsWith('/accounts/'))) throw new ImportError(INSTAGRAM_HINT);
	if (/application\/pdf/i.test(res.contentType) || looksLikePdf(res.body)) {
		const name = decodeURIComponent(res.url.pathname.split('/').pop() || '') || 'rezept.pdf';
		throw new PdfLink(new File([new Uint8Array(res.body)], name, { type: 'application/pdf' }), res.url.href);
	}
	if (!/html|xml/i.test(res.contentType)) throw new ImportError('Der Link führt nicht auf eine Webseite oder ein PDF (z. B. auf ein Bild).');
	if (res.body.length > 6 * 1024 * 1024) throw new ImportError('Die Seite ist zu groß.');
	const charset = /charset=([\w-]+)/i.exec(res.contentType)?.[1]?.toLowerCase();
	let html: string;
	try {
		html = new TextDecoder(charset && charset !== 'utf8' ? charset : 'utf-8').decode(res.body);
	} catch {
		html = res.body.toString('utf8');
	}
	const page = parseRecipePage(html, res.url);
	if (instagram) {
		if (page.text.length < 150) throw new ImportError(INSTAGRAM_HINT);
		return { ...page, url: withoutQuery(res.url.href) };
	}
	if (!page.structured && page.text.length < 300) throw new ImportError('Auf der Seite wurde kein Rezept gefunden.');
	return { ...page, url: res.url.href };
}

/** Rezeptbild laden (für „Foto vom Gericht“). */
export async function loadImage(url: string): Promise<File | null> {
	const res = await safeFetch(url, { maxBytes: 20 * 1024 * 1024, accept: 'image/avif,image/webp,image/jpeg,image/png,image/*;q=0.8' });
	const type = res.contentType.split(';')[0].trim().toLowerCase();
	if (!type.startsWith('image/') || type === 'image/svg+xml') return null;
	return new File([new Uint8Array(res.body)], 'web-bild', { type });
}
