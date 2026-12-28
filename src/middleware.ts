import type { MiddlewareHandler } from 'astro';
import { env } from 'cloudflare:workers';
import { getDb } from './db/client';
import { checkCsrf, csrfToken, sameOrigin } from './server/auth/csrf';
import { getSession, sessionCookie } from './server/auth/session';
import { BROWSER_CACHE_CONTROL, cacheKey, CACHED_PATHS, defaultCache, purgePublicCache, securityHeaders, WORKER_CACHE_CONTROL } from './server/security/headers';

type Context = Parameters<MiddlewareHandler>[0];
type Next = Parameters<MiddlewareHandler>[1];

/** Admin pages that work without a session. */
const PUBLIC_ADMIN = new Set(['/admin/login', '/admin/forgot', '/admin/reset']);
const SAFE_METHODS = new Set(['GET', 'HEAD']);
const DEV_SERVER = import.meta.env.DEV && import.meta.env.MODE === 'development';

/** A copy with editable headers (a redirect's own headers are read-only) and the security headers. */
function finish(response: Response, cacheControl?: string, setCookie?: string): Response {
	const copy = new Response(response.body, response);
	for (const [name, value] of Object.entries(securityHeaders())) copy.headers.set(name, value);
	// `astro dev` writes its own inline dev scripts with other hashes, so there the policy only reports.
	if (DEV_SERVER) {
		copy.headers.set('Content-Security-Policy-Report-Only', copy.headers.get('Content-Security-Policy') ?? '');
		copy.headers.delete('Content-Security-Policy');
	}
	if (cacheControl) copy.headers.set('Cache-Control', cacheControl);
	if (setCookie && !copy.headers.has('Set-Cookie')) copy.headers.append('Set-Cookie', setCookie);
	return copy;
}

const forbidden = () => finish(new Response('Forbidden', { status: 403 }), 'no-store');

/** Runs work after the response when the platform allows it (not in tests). */
function later(context: Context, work: Promise<unknown>): Promise<unknown> | undefined {
	const cf = (context.locals as Partial<App.Locals>).cfContext;
	if (cf) {
		cf.waitUntil(work);
		return undefined;
	}
	return work;
}

/**
 * Every /admin page needs a session, except sign-in and password reset. Admin
 * POSTs need the session's CSRF token and the site's Origin; the public admin
 * forms need the Origin. A successful admin change purges the public page cache.
 */
async function admin(context: Context, next: Next, path: string): Promise<Response> {
	const unsafe = !SAFE_METHODS.has(context.request.method);
	if (PUBLIC_ADMIN.has(path)) {
		if (unsafe && !sameOrigin(context.request, env.SITE_URL)) return forbidden();
		return finish(await next(), 'no-store');
	}

	const session = await getSession(getDb(env), context.request.headers.get('Cookie'), new Date());
	if (!session) return unsafe ? forbidden() : finish(context.redirect('/admin/login', 302), 'no-store');
	if (unsafe && !(await checkCsrf(context.request, session.token, env.SESSION_SECRET, env.SITE_URL))) return forbidden();

	context.locals.admin = { userId: session.userId, csrf: await csrfToken(session.token, env.SESSION_SECRET) };
	const response = await next();
	if (unsafe && response.status < 400) await later(context, purgePublicCache(context.url.origin));
	// Slide the browser's cookie along with the stored expiry, unless the page set its own (sign-out).
	return finish(response, 'no-store', sessionCookie(session.token));
}

/** A copy of a response with a different Cache-Control. */
function withCacheControl(response: Response, cacheControl: string): Response {
	const copy = new Response(response.body, response);
	copy.headers.set('Cache-Control', cacheControl);
	return copy;
}

/** Home and the order page come from the Worker's cache for up to 60 seconds; browsers never keep them. */
async function cachedPage(context: Context, next: Next, path: string): Promise<Response> {
	const key = cacheKey(context.url.origin, path);
	const hit = await defaultCache().match(key);
	if (hit) return withCacheControl(hit, BROWSER_CACHE_CONTROL);
	const response = await next();
	if (response.status !== 200 || response.headers.has('Set-Cookie')) return finish(response, 'no-store');
	const page = finish(response, WORKER_CACHE_CONTROL);
	await later(context, defaultCache().put(key, page.clone()));
	return withCacheControl(page, BROWSER_CACHE_CONTROL);
}

export const onRequest: MiddlewareHandler = async (context, next) => {
	const path = context.url.pathname.replace(/\/+$/, '') || '/';
	if (path === '/admin' || path.startsWith('/admin/')) return admin(context, next, path);
	if (path.startsWith('/api/')) return finish(await next(), 'no-store');
	if (context.request.method === 'GET' && !context.url.search && CACHED_PATHS.includes(path)) return cachedPage(context, next, path);

	const response = await next();
	// Photos and other responses that set their own caching keep it; browsers re-check public pages.
	if (response.headers.has('Cache-Control')) return finish(response);
	return finish(response, response.status === 200 && SAFE_METHODS.has(context.request.method) ? BROWSER_CACHE_CONTROL : 'no-store');
};
