import { constantTimeEqual } from './password';

const encoder = new TextEncoder();

/** A per-session CSRF token: base64url HMAC-SHA256 of the session token. */
export async function csrfToken(sessionToken: string, secret: string): Promise<string> {
	const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(sessionToken)));
	let s = '';
	for (const b of mac) s += String.fromCharCode(b);
	return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** True when the request comes from the site itself (the `Origin` header). */
export function sameOrigin(request: Request, siteUrl: string): boolean {
	const origin = request.headers.get('Origin');
	return origin !== null && origin === new URL(siteUrl).origin;
}

/** The `X-CSRF-Token` header or the `_csrf` form field must match, and `Origin` must be the site. */
export async function checkCsrf(request: Request, sessionToken: string, secret: string, siteUrl: string): Promise<boolean> {
	if (!sameOrigin(request, siteUrl)) return false;
	let sent = request.headers.get('X-CSRF-Token');
	const type = request.headers.get('Content-Type') ?? '';
	if (!sent && (type.startsWith('application/x-www-form-urlencoded') || type.startsWith('multipart/form-data'))) {
		try {
			const field = (await request.clone().formData()).get('_csrf');
			sent = typeof field === 'string' ? field : null;
		} catch {
			return false;
		}
	}
	if (!sent) return false;
	const expected = await csrfToken(sessionToken, secret);
	return constantTimeEqual(encoder.encode(sent), encoder.encode(expected));
}
