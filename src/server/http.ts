export const BAD_REQUEST_MESSAGE = 'Something went wrong with your request. Please refresh the page and try again.';

/**
 * Reads a JSON request body of at most `maxBytes`. Returns the parsed value,
 * or the error response to send (413 when too large, 400 when not JSON).
 */
export async function readJson(request: Request, maxBytes: number): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
	const raw = await request.text();
	if (new TextEncoder().encode(raw).length > maxBytes) {
		return { ok: false, response: Response.json({ errors: { _form: BAD_REQUEST_MESSAGE } }, { status: 413 }) };
	}
	try {
		return { ok: true, value: JSON.parse(raw) };
	} catch {
		return { ok: false, response: Response.json({ errors: { _form: BAD_REQUEST_MESSAGE } }, { status: 400 }) };
	}
}

/** A JSON API response that is never cached. */
export function jsonResponse(body: unknown, status: number): Response {
	return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
