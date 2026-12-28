import type { MiddlewareHandler } from 'astro';
import { env } from 'cloudflare:workers';
import { getDb } from './db/client';
import { checkCsrf, csrfToken, sameOrigin } from './server/auth/csrf';
import { getSession, sessionCookie } from './server/auth/session';

/** Admin pages that work without a session. */
const PUBLIC_ADMIN = new Set(['/admin/login', '/admin/forgot', '/admin/reset']);
const SAFE_METHODS = new Set(['GET', 'HEAD']);

const forbidden = () => new Response('Forbidden', { status: 403, headers: { 'Cache-Control': 'no-store' } });

/** A copy with editable headers (a redirect's own headers are read-only), marked no-store. */
function noStore(response: Response, setCookie?: string): Response {
	const copy = new Response(response.body, response);
	copy.headers.set('Cache-Control', 'no-store');
	if (setCookie && !copy.headers.has('Set-Cookie')) copy.headers.append('Set-Cookie', setCookie);
	return copy;
}

/**
 * Every /admin page needs a session, except sign-in and password reset. Admin
 * POSTs need the session's CSRF token and the site's Origin; the public admin
 * forms need the Origin.
 */
export const onRequest: MiddlewareHandler = async (context, next) => {
	const path = context.url.pathname.replace(/\/+$/, '') || '/';
	if (path !== '/admin' && !path.startsWith('/admin/')) return next();

	const unsafe = !SAFE_METHODS.has(context.request.method);
	if (PUBLIC_ADMIN.has(path)) {
		if (unsafe && !sameOrigin(context.request, env.SITE_URL)) return forbidden();
		return noStore(await next());
	}

	const session = await getSession(getDb(env), context.request.headers.get('Cookie'), new Date());
	if (!session) return unsafe ? forbidden() : context.redirect('/admin/login', 302);
	if (unsafe && !(await checkCsrf(context.request, session.token, env.SESSION_SECRET, env.SITE_URL))) return forbidden();

	context.locals.admin = { userId: session.userId, csrf: await csrfToken(session.token, env.SESSION_SECRET) };
	// Slide the browser's cookie along with the stored expiry, unless the page set its own (sign-out).
	return noStore(await next(), sessionCookie(session.token));
};
