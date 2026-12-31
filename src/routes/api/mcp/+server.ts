import { errorResponse } from '#lib/server/api.ts';
import { requireFeature } from '#lib/server/features.ts';
import { answer, PROTOCOL_VERSIONS } from '#lib/server/mcp.ts';
import type { RequestHandler } from './$types';

/** Fragen sind klein – das große Limit für Foto-Uploads gilt hier nicht */
const MAX_BYTES = 64 * 1024;

/** MCP über „Streamable HTTP“: eine Nachricht hin, eine JSON-Antwort zurück. Zugang und Bereiche prüft api.ts. */
export const POST: RequestHandler = async ({ request, url, locals }) => {
	requireFeature('mcp');
	// Vorgabe des Protokolls gegen fremde Webseiten; Programme am Rechner schicken keinen Origin
	const from = request.headers.get('origin');
	if (from && from !== url.origin) return errorResponse(403, 'forbidden', 'Origin not allowed');
	const version = request.headers.get('mcp-protocol-version');
	// Ohne Angabe ist erlaubt, eine unbekannte nicht
	if (version && !PROTOCOL_VERSIONS.includes(version)) return errorResponse(400, 'bad_request', `Unsupported protocol version, supported: ${PROTOCOL_VERSIONS.join(', ')}`);
	if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return errorResponse(415, 'unsupported_media_type', 'Content-Type must be application/json');
	if (!(Number(request.headers.get('content-length') ?? NaN) <= MAX_BYTES)) return errorResponse(413, 'too_large', `Request needs a Content-Length of at most ${MAX_BYTES} bytes`);
	let message: unknown;
	try {
		message = await request.json();
	} catch {
		return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 });
	}
	const reply = answer(message, locals.apiScopes ?? [], url.origin);
	if (!reply) return new Response(null, { status: 202 });
	return Response.json(reply, { status: 'error' in reply && 'id' in reply && reply.id === null ? 400 : 200 });
};
