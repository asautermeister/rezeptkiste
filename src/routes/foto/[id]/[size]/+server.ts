import fs from 'node:fs';
import { Readable } from 'node:stream';
import { error } from '@sveltejs/kit';
import { getPhoto, photoPath, type PhotoSize } from '#lib/server/photos.ts';
import type { RequestHandler } from './$types';

const SIZES: PhotoSize[] = ['thumb', 'view', 'orig'];

export const GET: RequestHandler = ({ params, url }) => {
	const size = params.size as PhotoSize;
	if (!SIZES.includes(size)) error(404);
	const photo = getPhoto(Number(params.id));
	if (!photo) error(404);
	const { file, mime } = photoPath(photo, size);
	if (!fs.existsSync(file)) error(404);
	const stat = fs.statSync(file);
	const headers: Record<string, string> = {
		'Content-Type': mime,
		'Content-Length': String(stat.size),
		'Cache-Control': 'private, max-age=31536000, immutable'
	};
	if (url.searchParams.has('download')) {
		headers['Content-Disposition'] = `attachment; filename="rezept-foto-${photo.id}.${photo.file.split('.').pop()}"`;
	}
	return new Response(Readable.toWeb(fs.createReadStream(file)) as ReadableStream, { headers });
};
