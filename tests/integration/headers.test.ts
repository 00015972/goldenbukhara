import preactRenderer from '@astrojs/preact/server.js';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { seedDatabase } from '../../src/db/seed';
import { onRequest } from '../../src/middleware';
import Home from '../../src/pages/index.astro';
import OrderPage from '../../src/pages/order.astro';
import Privacy from '../../src/pages/privacy.astro';
import ReviewPage from '../../src/pages/review.astro';
import { csrfToken } from '../../src/server/auth/csrf';
import { createSession } from '../../src/server/auth/session';
import { getDb } from '../../src/db/client';
import { createUser } from '../../src/server/repos/users';
import { defaultCache, INLINE_SCRIPT_HASHES, purgePublicCache, securityHeaders } from '../../src/server/security/headers';

const SITE = 'http://localhost:4321';
const PRIVACY_NOTE = 'We use your details only to handle your order.';

function context(path: string, init: RequestInit = {}) {
	const request = new Request(`${SITE}${path}`, init);
	return {
		request,
		url: new URL(request.url),
		locals: {} as App.Locals,
		redirect: (to: string, status = 302) => new Response(null, { status, headers: { Location: to } }),
	} as unknown as Parameters<typeof onRequest>[0];
}
const html = () => new Response('<!doctype html><p>page</p>', { headers: { 'Content-Type': 'text/html' } });

async function render(page: typeof Home): Promise<string> {
	const c = await AstroContainer.create();
	c.addServerRenderer({ name: '@astrojs/preact', renderer: preactRenderer });
	c.addClientRenderer({ name: '@astrojs/preact', entrypoint: '@astrojs/preact/client.js' });
	return c.renderToString(page);
}

async function sha256(text: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
}

beforeEach(async () => {
	await env.DB.batch(['menu_items', 'packages', 'settings', 'page_blocks', 'reviews'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
	await seedDatabase(env.DB);
	await purgePublicCache(SITE);
});

describe('securityHeaders', () => {
	it('sends the policy from the plan, with hashes for Astro’s island scripts', () => {
		const h = securityHeaders();
		const csp = h['Content-Security-Policy'];
		expect(csp).toContain("default-src 'self'");
		expect(csp).toMatch(/script-src 'self' https:\/\/challenges\.cloudflare\.com( 'sha256-[A-Za-z0-9+/=]+')+;/);
		for (const part of [
			'frame-src https://challenges.cloudflare.com',
			"img-src 'self' data: blob:",
			"style-src 'self' 'unsafe-inline'",
			"connect-src 'self'",
			"base-uri 'self'",
			"form-action 'self'",
			"frame-ancestors 'none'",
		]) {
			expect(csp).toContain(part);
		}
		expect(csp).not.toContain("'unsafe-inline' https"); // never in script-src
		expect(h['X-Content-Type-Options']).toBe('nosniff');
		expect(h['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
		expect(h['Permissions-Policy']).toBe('camera=(), microphone=(), geolocation=()');
	});

	it('allows every inline script the pages render, and nothing more', async () => {
		const found = new Set<string>();
		for (const page of [Home, OrderPage, ReviewPage, Privacy]) {
			for (const m of (await render(page)).matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="application\/(?:ld\+)?json")[^>]*>([\s\S]*?)<\/script>/g)) {
				found.add(await sha256(m[1]));
			}
		}
		// If this fails after an Astro upgrade, replace INLINE_SCRIPT_HASHES with the hashes printed here.
		expect([...found].sort()).toEqual([...INLINE_SCRIPT_HASHES].sort());
	});
});

describe('middleware headers and cache rules', () => {
	it('puts every security header on /, /order and /admin/login', async () => {
		for (const path of ['/', '/order', '/admin/login']) {
			const res = (await onRequest(context(path), async () => html())) as Response;
			for (const [name, value] of Object.entries(securityHeaders())) expect(res.headers.get(name), `${path} ${name}`).toBe(value);
		}
	});

	it('makes browsers check public pages every time (the Worker keeps its own copy), and never caches admin or API responses', async () => {
		const home = (await onRequest(context('/'), async () => html())) as Response;
		expect(home.headers.get('Cache-Control')).toBe('no-cache');
		const fromCache = (await onRequest(context('/'), async () => html())) as Response;
		expect(fromCache.headers.get('Cache-Control')).toBe('no-cache');
		const privacy = (await onRequest(context('/privacy'), async () => html())) as Response;
		expect(privacy.headers.get('Cache-Control')).toBe('no-cache');
		const login = (await onRequest(context('/admin/login'), async () => html())) as Response;
		expect(login.headers.get('Cache-Control')).toBe('no-store');
		const redirect = (await onRequest(context('/admin/orders'), async () => html())) as Response;
		expect(redirect.status).toBe(302);
		expect(redirect.headers.get('Cache-Control')).toBe('no-store');
		expect(redirect.headers.get('Content-Security-Policy')).toBe(securityHeaders()['Content-Security-Policy']);
		const api = (await onRequest(context('/api/orders', { method: 'POST' }), async () => new Response('{}'))) as Response;
		expect(api.headers.get('Cache-Control')).toBe('no-store');
	});

	it('keeps the long cache of photos', async () => {
		const res = (await onRequest(context('/media/img/a.png'), async () => new Response('x', { headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } }))) as Response;
		expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
	});

	it('serves / from the cache until an admin save purges it', async () => {
		const next = vi.fn(async () => html());
		await onRequest(context('/'), next);
		await onRequest(context('/'), next);
		expect(next).toHaveBeenCalledTimes(1);

		await purgePublicCache(SITE);
		await onRequest(context('/'), next);
		expect(next).toHaveBeenCalledTimes(2);
	});

	it('does not serve a page cached by an earlier deploy', async () => {
		await defaultCache().put(new Request(`${SITE}/`), new Response('<p>old build</p>', { headers: { 'Cache-Control': 'public, max-age=60' } }));
		const next = vi.fn(async () => html());
		const res = (await onRequest(context('/'), next)) as Response;
		expect(next).toHaveBeenCalledTimes(1);
		expect(await res.text()).toContain('page');
	});

	it('purges / when an admin save goes through the middleware', async () => {
		const db = getDb(env);
		await env.DB.prepare("DELETE FROM admin_users WHERE email = 'cache-owner@example.com'").run();
		const userId = await createUser(db, 'cache-owner@example.com', 'not-a-real-hash');
		const { token } = await createSession(db, userId, new Date());
		const next = vi.fn(async () => html());
		await onRequest(context('/'), next);
		await onRequest(context('/'), next);
		expect(next).toHaveBeenCalledTimes(1);

		const save = context('/admin/rules', {
			method: 'POST',
			headers: { Cookie: `gb_session=${token}`, Origin: SITE, 'X-CSRF-Token': await csrfToken(token, env.SESSION_SECRET) },
		});
		const saved = (await onRequest(save, async () => new Response(null, { status: 303, headers: { Location: '/admin/rules' } }))) as Response;
		expect(saved.status).toBe(303);
		await onRequest(context('/'), next);
		expect(next).toHaveBeenCalledTimes(2);
	});

	it('does not cache an error page or a request with a query string', async () => {
		const failing = vi.fn(async () => new Response('oops', { status: 500 }));
		await onRequest(context('/order'), failing);
		await onRequest(context('/order'), failing);
		expect(failing).toHaveBeenCalledTimes(2);
		const next = vi.fn(async () => html());
		await onRequest(context('/?utm=1'), next);
		await onRequest(context('/?utm=1'), next);
		expect(next).toHaveBeenCalledTimes(2);
	});
});

describe('privacy note', () => {
	it('appears on /order, in the footer of Home, and the privacy page exists', async () => {
		expect(await render(OrderPage)).toContain(PRIVACY_NOTE);
		const home = await render(Home);
		expect(home.slice(home.indexOf('<footer'))).toContain(PRIVACY_NOTE);
		const privacy = await render(Privacy);
		expect(privacy).toContain('<h1');
		expect(privacy).toContain('Privacy Act 2020');
	});
});
