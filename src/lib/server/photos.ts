import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { config } from './config.ts';
import { db } from './db.ts';
import type { ExtractorImage } from './extractor/types.ts';

export type PhotoSize = 'thumb' | 'view' | 'orig';
const SIZES = { thumb: 480, view: 1600 } as const;

/** erlaubte Formate (laut sharp) → MIME-Typ, mit dem das Original ausgeliefert wird */
const FORMATS: Record<string, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heif: 'image/heif' };
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export const PDF_MIME = 'application/pdf';
/** PDFs gehen unverändert an die KI; Gemini nimmt pro Anfrage höchstens ~20 MB (Base64 inklusive). */
export const MAX_PDF_BYTES = 12 * 1024 * 1024;
/** Mehr Seiten sind kaum noch eine Rezeptsammlung zum Prüfen – und Claude liest höchstens 100. */
export const MAX_PDF_PAGES = 50;

export const isPdf = (photo: { mime: string }) => photo.mime === PDF_MIME;

/** Beginnt der Inhalt mit der PDF-Kennung? (Dateiendung und Typangabe des Browsers zählen nicht.) */
export const looksLikePdf = (buf: Buffer) => buf.subarray(0, 1024).includes('%PDF-');

/**
 * Seitenzahl grob aus den Seitenobjekten zählen. Liegen sie in komprimierten Objekt-Streams,
 * findet das nichts – dann 0, und die KI bekommt das PDF trotzdem.
 */
export function pdfPageCount(buf: Buffer) {
	return buf.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
}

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
	opts: { kind?: string; uploadedBy?: string; cookbookId?: number | null; page?: string | null; allowPdf?: boolean } = {}
): Promise<PhotoRow> {
	if (file.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name}: Datei ist zu groß (max. 25 MB)`);
	const buf = Buffer.from(await file.arrayBuffer());
	if (looksLikePdf(buf)) {
		// nur als Rezeptvorlage, nicht als Foto vom Gericht oder Bild einer Webseite
		if (!opts.allowPdf) throw new Error(`${file.name}: kein unterstütztes Bildformat (JPEG, PNG, WebP, HEIC)`);
		return savePdf(buf, file.name, opts);
	}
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

/**
 * PDF als Vorlage speichern: nur das Original, ohne Anzeigeversionen – die Oberfläche zeigt dafür
 * einen Link zum Öffnen. Es steht in `photos`, damit es wie ein Foto am Rezept hängt.
 */
async function savePdf(
	buf: Buffer,
	name: string,
	opts: { kind?: string; uploadedBy?: string; cookbookId?: number | null; page?: string | null }
): Promise<PhotoRow> {
	if (buf.length > MAX_PDF_BYTES) throw new Error(`${name}: PDF ist zu groß (max. 12 MB)`);
	const pages = pdfPageCount(buf);
	if (pages > MAX_PDF_PAGES) {
		throw new Error(`${name}: PDF hat ${pages} Seiten (max. ${MAX_PDF_PAGES}) – bitte nur die Seiten mit den Rezepten speichern`);
	}
	const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
	const existing = db().prepare('SELECT * FROM photos WHERE sha256 = ?').get(sha256) as PhotoRow | undefined;
	if (existing) return existing;

	const fileName = `${sha256}.pdf`;
	fs.writeFileSync(path.join(dir('orig'), fileName), buf);
	return db()
		.prepare(
			`INSERT INTO photos (sha256, file, mime, width, height, kind, cookbook_id, page, uploaded_by)
			 VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?) RETURNING *`
		)
		.get(sha256, fileName, PDF_MIME, opts.kind ?? 'original', opts.cookbookId ?? null, opts.page ?? null, opts.uploadedBy ?? null) as PhotoRow;
}

export function getPhoto(id: number) {
	return db().prepare('SELECT * FROM photos WHERE id = ?').get(id) as PhotoRow | undefined;
}

export function photoPath(photo: PhotoRow, size: PhotoSize) {
	if (size === 'orig') return { file: path.join(config.photoDir, 'orig', photo.file), mime: photo.mime };
	return { file: path.join(config.photoDir, size, `${photo.sha256}.webp`), mime: 'image/webp' };
}

/** Vorlage für die KI-Erkennung: Fotos gedreht, lange Kante max. 2400 px, JPEG; PDFs unverändert. */
export async function photoForExtraction(photo: PhotoRow): Promise<ExtractorImage> {
	const { file } = photoPath(photo, 'orig');
	if (isPdf(photo)) return { data: fs.readFileSync(file), mime: PDF_MIME };
	const data = await sharp(file)
		.rotate()
		.resize(2400, 2400, { fit: 'inside', withoutEnlargement: true })
		.jpeg({ quality: 90 })
		.toBuffer();
	return { data, mime: 'image/jpeg' as const };
}
