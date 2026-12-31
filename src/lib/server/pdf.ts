import { locale, translate } from '#lib/i18n/index.ts';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { formatQty as fmtQty, toMetric, unitLabel as unitName, type UnitSystem } from '#lib/units.ts';
import { unitLang } from '#lib/languages.ts';
import { planFactor } from '#lib/plan.ts';
import { getPhoto, photoPath } from './photos.ts';
import type { Recipe } from './recipes.ts';

/**
 * Rezept als PDF – möglichst auf genau einer A4-Seite.
 * Reihenfolge beim Einpassen: erst das Foto weglassen, dann die Schrift verkleinern (bis 70 %).
 * Passt es dann immer noch nicht, läuft das Rezept einspaltig über mehrere Seiten.
 */

const PAGE = { w: 595.28, h: 841.89 }; // A4 in pt
const M = 42; // Rand ≈ 15 mm
const W = PAGE.w - 2 * M;
const FOOTER = 22;
const BOTTOM = PAGE.h - M - FOOTER;
const PHOTO_H = 170;
const C = { text: '#2b2420', muted: '#75685e', accent: '#8a4b2a', line: '#e5dccf' };

// Die eingebauten PDF-Schriften können nur WinAnsi (Latin-1 plus ein paar Zeichen)
const WINANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const REPLACE: Record<string, string> = {
	'⅓': '1/3',
	'⅔': '2/3',
	'⅛': '1/8',
	'⅜': '3/8',
	'⅝': '5/8',
	'⅞': '7/8',
	'−': '-',
	'⚠': '(!)',
	'→': '->',
	'←': '<-',
	'✓': 'v',
	' ': ' ',
	' ': ' '
};
export function pdfText(s: string | null | undefined): string {
	let out = '';
	for (const ch of (s ?? '').normalize('NFC')) {
		const code = ch.codePointAt(0)!;
		// „1⅓“ wird zu „1 1/3“, nicht zu „11/3“
		if (REPLACE[ch] !== undefined) out += /\d$/.test(out) && /^\d/.test(REPLACE[ch]) ? ` ${REPLACE[ch]}` : REPLACE[ch];
		else if (ch === '\n' || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WINANSI_EXTRA.has(ch)) out += ch;
		else if (code >= 0x1f000 || (code >= 0x2600 && code <= 0x27bf) || ch === '️') continue; // Emoji weglassen
		else out += '?';
	}
	return out;
}

function minutes(r: Recipe, m: number | null) {
	if (!m) return null;
	return translate(unitLang(r.lang), 'time.minutes', m);
}

function host(url: string) {
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return url;
	}
}

export interface PdfOptions {
	/** gewünschte Portionen; null = wie im Rezept */
	servings: number | null;
	system: UnitSystem;
}

interface Layout {
	scale: number;
	photo: boolean;
	/** einspaltig mit Seitenumbrüchen – nur, wenn nichts auf eine Seite passt */
	flow: boolean;
}

type Doc = PDFKit.PDFDocument;

/**
 * Zeichnet das Rezept (draw = true) oder misst nur (draw = false). Gibt die Endhöhe y zurück.
 * Beide Wege laufen durch denselben Code, damit Messen und Zeichnen nicht auseinanderlaufen.
 */
function layout(doc: Doc, r: Recipe, o: PdfOptions, L: Layout, photo: Buffer | null, draw: boolean): number {
	// Mengen und Einheiten in der Sprache der Fassung (andere Sprachen: englisch)
	const formatQty = (q: number | null) => fmtQty(q, unitLang(r.lang));
	const unitLabel = (u: Parameters<typeof unitName>[0], q: number | null) => unitName(u, q, unitLang(r.lang));
	const s = L.scale;
	let y = M;
	const factor = planFactor(o.servings, r.servings_qty);

	const text = (str: string, x: number, yy: number, width: number, font: string, size: number, color = C.text, opts: PDFKit.Mixins.TextOptions = {}) => {
		doc.font(font).fontSize(size);
		const h = doc.heightOfString(str, { width, lineGap: size * 0.18, ...opts });
		if (draw) doc.fillColor(color).text(str, x, yy, { width, lineGap: size * 0.18, ...opts });
		return h;
	};
	// Seitenumbruch nur im Notfall-Fluss
	const room = (h: number) => {
		if (!L.flow || y + h <= BOTTOM) return;
		if (draw) doc.addPage();
		y = M;
	};

	// --- Kopf
	y += text(pdfText(r.title), M, y, W, 'Times-Bold', 24 * s, C.text) + 4 * s;
	if (r.origin) y += text(pdfText(translate(unitLang(r.lang), 'pdf.origin', r.origin)), M, y, W, 'Times-Italic', 12 * s, C.accent) + 2 * s;

	const servings = o.servings ?? r.servings_qty;
	const lg = unitLang(r.lang);
	const facts = [
		// ohne Portionsangabe im Rezept: „½ × Rezept“
		!servings ? null
			: r.servings_qty ? translate(lg, 'pdf.for', formatQty(servings), r.servings_unit ?? translate(lg, 'pub.servings'))
			: `${formatQty(servings)} ${translate(lg, 'plan.times')}`,
		minutes(r, r.prep_min) && `${translate(lg, 'recipe.prep')} ${minutes(r, r.prep_min)}`,
		minutes(r, r.cook_min) && `${translate(lg, 'recipe.cook')} ${minutes(r, r.cook_min)}`,
		minutes(r, r.rest_min) && `${translate(lg, 'recipe.rest')} ${minutes(r, r.rest_min)}`,
		r.source_text && `${translate(lg, 'recipe.source')} ${r.source_text}`,
		r.source_url && `${translate(lg, 'recipe.source')} ${host(r.source_url)}`
	].filter(Boolean);
	if (facts.length) y += text(pdfText(facts.join('  ·  ')), M, y, W, 'Helvetica', 9 * s, C.muted) + 4 * s;
	if (r.description) y += text(pdfText(r.description), M, y, W, 'Helvetica', 10.5 * s, C.text) + 4 * s;

	// --- Foto vom Gericht
	if (L.photo && photo) {
		y += 6 * s;
		const h = PHOTO_H * s;
		if (draw) {
			doc.save();
			doc.roundedRect(M, y, W, h, 8).clip();
			doc.image(photo, M, y, { width: W, height: h });
			doc.restore();
		}
		y += h;
	}
	y += 14 * s;

	// --- Zutaten und Zubereitung
	const ingW = L.flow ? W : W * 0.36;
	const gap = 20 * s;
	const stepX = L.flow ? M : M + ingW + gap;
	const stepW = L.flow ? W : W - ingW - gap;
	const top = y;

	let iy = y;
	iy += text(translate(unitLang(r.lang), 'recipe.ingredients'), M, iy, ingW, 'Times-Bold', 14 * s, C.accent) + 4 * s;
	let group: string | null = null;
	const qtyW = 62 * s;
	for (const ing of r.ingredients) {
		if ((ing.group ?? null) !== group) {
			group = ing.group ?? null;
			if (group) {
				if (L.flow) {
					y = iy;
					room(20 * s);
					iy = y;
				}
				iy += 4 * s;
				iy += text(pdfText(group), M, iy, ingW, 'Times-Bold', 10.5 * s, C.text) + 2 * s;
			}
		}
		const conv = (q: number | null) => {
			const scaled = q === null ? null : q * factor;
			return o.system === 'metric' ? toMetric(scaled, ing.unit) : { qty: scaled, unit: ing.unit };
		};
		const d = conv(ing.qty);
		const dmax = ing.qty_max !== null ? conv(ing.qty_max) : null;
		const qty = [formatQty(d.qty) + (dmax ? `–${formatQty(dmax.qty)}` : ''), unitLabel(d.unit, dmax?.qty ?? d.qty)]
			.filter(Boolean)
			.join(' ');
		const item = ing.item + (ing.note ? `, ${ing.note}` : '');
		doc.font('Helvetica').fontSize(9.5 * s);
		const h = Math.max(
			doc.font('Helvetica-Bold').heightOfString(pdfText(qty), { width: qtyW }),
			doc.font('Helvetica').heightOfString(pdfText(item), { width: ingW - qtyW - 6 * s })
		);
		if (L.flow) {
			y = iy;
			room(h);
			iy = y;
		}
		text(pdfText(qty), M, iy, qtyW, 'Helvetica-Bold', 9.5 * s, C.text, { align: 'right' });
		text(pdfText(item), M + qtyW + 6 * s, iy, ingW - qtyW - 6 * s, 'Helvetica', 9.5 * s);
		iy += h + 3.5 * s;
	}

	let sy = L.flow ? iy + 12 * s : top;
	if (L.flow) {
		y = sy;
		room(40 * s);
		sy = y;
	}
	sy += text(translate(unitLang(r.lang), 'recipe.steps'), stepX, sy, stepW, 'Times-Bold', 14 * s, C.accent) + 4 * s;
	const numW = 16 * s;
	r.steps.forEach((st, i) => {
		doc.font('Helvetica').fontSize(10 * s);
		const h = doc.heightOfString(pdfText(st.text), { width: stepW - numW, lineGap: 10 * s * 0.18 });
		if (L.flow) {
			y = sy;
			room(h);
			sy = y;
		}
		text(`${i + 1}.`, stepX, sy, numW, 'Helvetica-Bold', 10 * s, C.accent);
		text(pdfText(st.text), stepX + numW, sy, stepW - numW, 'Helvetica', 10 * s);
		sy += h + 6 * s;
	});

	y = Math.max(iy, sy);

	// --- Anmerkungen
	if (r.notes) {
		y += 8 * s;
		doc.font('Helvetica').fontSize(9.5 * s);
		const h = doc.heightOfString(pdfText(r.notes), { width: W });
		room(h + 20 * s);
		if (draw) doc.moveTo(M, y).lineTo(M + W, y).lineWidth(0.6).strokeColor(C.line).stroke();
		y += 8 * s;
		y += text(translate(unitLang(r.lang), 'recipe.notes'), M, y, W, 'Times-Bold', 12 * s, C.accent) + 3 * s;
		y += text(pdfText(r.notes), M, y, W, 'Helvetica', 9.5 * s, C.text);
	}
	return y;
}

async function dishPhoto(r: Recipe): Promise<Buffer | null> {
	if (!r.dish_photo_id) return null;
	const photo = getPhoto(r.dish_photo_id);
	if (!photo) return null;
	try {
		// Banner im Seitenverhältnis des Platzes zuschneiden, doppelte Auflösung für den Druck
		return await sharp(photoPath(photo, 'view').file)
			.resize(Math.round(W * 2), Math.round(PHOTO_H * 2), { fit: 'cover', position: 'attention' })
			.jpeg({ quality: 82 })
			.toBuffer();
	} catch {
		return null;
	}
}

export async function recipePdf(r: Recipe, o: PdfOptions, opts: { by?: string | null } = {}): Promise<Buffer> {
	const photo = await dishPhoto(r);
	const doc = new PDFDocument({
		size: 'A4',
		// unten kein Rand: die Fußzeile steht dort, und Umbrüche steuert layout() selbst
		margins: { top: M, left: M, right: M, bottom: 0 },
		bufferPages: true,
		info: { Title: pdfText(r.title), Creator: 'Rezeptkiste', Author: pdfText(r.origin ?? r.created_by ?? '') },
		autoFirstPage: true
	});
	const chunks: Buffer[] = [];
	doc.on('data', (c: Buffer) => chunks.push(c));
	const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

	// Erst mit Foto, dann ohne – und jeweils die Schrift schrittweise kleiner
	const candidates: Layout[] = [];
	if (photo) for (const scale of [1, 0.94]) candidates.push({ scale, photo: true, flow: false });
	for (const scale of [1, 0.94, 0.88, 0.82, 0.76, 0.7]) candidates.push({ scale, photo: false, flow: false });
	const fits = candidates.find((L) => layout(doc, r, o, L, photo, false) <= BOTTOM);
	const chosen = fits ?? { scale: 0.85, photo: false, flow: true };
	layout(doc, r, o, chosen, photo, true);

	// Fußzeile auf jeder Seite
	const range = doc.bufferedPageRange();
	for (let i = range.start; i < range.start + range.count; i++) {
		doc.switchToPage(i);
		const footer = pdfText(
			['Rezeptkiste', r.created_by && translate(unitLang(r.lang), 'pdf.createdBy', r.created_by), opts.by && opts.by !== r.created_by && translate(unitLang(r.lang), 'pdf.sharedBy', opts.by)]
				.filter(Boolean)
				.join(' · ')
		);
		doc.font('Helvetica').fontSize(7.5).fillColor(C.muted);
		doc.text(footer, M, PAGE.h - M - 8, { width: W * 0.7, lineBreak: false });
		const right = range.count > 1 ? translate(unitLang(r.lang), 'pdf.page', i - range.start + 1, range.count) : new Date().toLocaleDateString(locale(unitLang(r.lang)));
		doc.text(right, M + W * 0.7, PAGE.h - M - 8, { width: W * 0.3, align: 'right', lineBreak: false });
	}
	doc.end();
	return done;
}
