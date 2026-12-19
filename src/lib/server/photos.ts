import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { config } from './config.ts';
import { db } from './db.ts';

export type PhotoSize = 'thumb' | 'view' | 'orig';
const SIZES = { thumb: 480, view: 1600 } as const;

/** erlaubte Formate (laut sharp) → MIME-Typ, mit dem das Original ausgeliefert wird */
const FORMATS: Record<string, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heif: 'image/heif' };
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export interface PhotoRow {
	id: number;
	sha256: string;
	file: string;
	mime: string;
	width: number | null;
	height: number | null;
	kind: string;
	page: string | null;
}

function dir(sub: string) {
	const d = path.join(config.photoDir, sub);
	fs.mkdirSync(d, { recursive: true });
	return d;
}

/** Speichert das Original unverändert und erzeugt Anzeigeversionen (WebP, ohne EXIF). */
export async function savePhoto(
	file: File,
	opts: { kind?: string; uploadedBy?: string; cookbookId?: number | null; page?: string | null } = {}
): Promise<PhotoRow> {
	if (file.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name}: Datei ist zu groß (max. 25 MB)`);
	const buf = Buffer.from(await file.arrayBuffer());
	const meta = await sharp(buf).metadata().catch(() => null);
	if (!meta?.format) throw new Error(`${file.name}: kein lesbares Bild`);
	// Nur Fotoformate – SVG, GIF, TIFF, PDF o. ä. liest sharp zwar auch, gehören aber nicht hierher.
	// sharp meldet HEIC und AVIF beide als „heif“.
	const mime = FORMATS[meta.format];
	if (!mime) throw new Error(`${file.name}: kein unterstütztes Bildformat (JPEG, PNG, WebP, HEIC)`);

	const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
	const existing = db().prepare('SELECT * FROM photos WHERE sha256 = ?').get(sha256) as PhotoRow | undefined;
	if (existing) return existing;

	const ext = meta.format === 'jpeg' ? 'jpg' : meta.format;
	const fileName = `${sha256}.${ext}`;
	fs.writeFileSync(path.join(dir('orig'), fileName), buf);

	const rotated = sharp(buf).rotate(); // EXIF-Ausrichtung anwenden; Ausgabe ohne Metadaten
	for (const [size, px] of Object.entries(SIZES)) {
		await rotated
			.clone()
			.resize(px, px, { fit: 'inside', withoutEnlargement: true })
			.webp({ quality: size === 'thumb' ? 70 : 82 })
			.toFile(path.join(dir(size), `${sha256}.webp`));
	}
	const { width, height } = await rotated.clone().toBuffer({ resolveWithObject: true }).then((r) => r.info);

	const row = db()
		.prepare(
			`INSERT INTO photos (sha256, file, mime, width, height, kind, cookbook_id, page, uploaded_by)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`
		)
		.get(
			sha256,
			fileName,
			mime,
			width,
			height,
			opts.kind ?? 'original',
			opts.cookbookId ?? null,
			opts.page ?? null,
			opts.uploadedBy ?? null
		) as PhotoRow;
	return row;
}

export function getPhoto(id: number) {
	return db().prepare('SELECT * FROM photos WHERE id = ?').get(id) as PhotoRow | undefined;
}

export function photoPath(photo: PhotoRow, size: PhotoSize) {
	if (size === 'orig') return { file: path.join(config.photoDir, 'orig', photo.file), mime: photo.mime };
	return { file: path.join(config.photoDir, size, `${photo.sha256}.webp`), mime: 'image/webp' };
}

/** Bild für die KI-Erkennung: gedreht, lange Kante max. 2400 px, JPEG. */
export async function photoForExtraction(photo: PhotoRow) {
	const { file } = photoPath(photo, 'orig');
	const data = await sharp(file)
		.rotate()
		.resize(2400, 2400, { fit: 'inside', withoutEnlargement: true })
		.jpeg({ quality: 90 })
		.toBuffer();
	return { data, mime: 'image/jpeg' as const };
}
