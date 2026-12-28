import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getDb } from '../../db/client';
import { clearSessionCookie, destroySession, getSession } from '../../server/auth/session';

export const prerender = false;

/** Ends the session. The middleware has already checked the CSRF token. */
export const POST: APIRoute = async ({ request }) => {
	const db = getDb(env);
	const session = await getSession(db, request.headers.get('Cookie'), new Date());
	if (session) await destroySession(db, session.token);
	return new Response(null, { status: 303, headers: { Location: '/admin/login', 'Set-Cookie': clearSessionCookie() } });
};
