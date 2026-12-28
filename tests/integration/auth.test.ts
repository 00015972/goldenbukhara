import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../src/db/client';
import { onRequest } from '../../src/middleware';
import { adminInsertSql } from '../../src/server/auth/adminSql';
import { csrfToken } from '../../src/server/auth/csrf';
import { attemptLogin } from '../../src/server/auth/login';
import { hashPassword, verifyPassword } from '../../src/server/auth/password';
import { requestPasswordReset, resetPassword } from '../../src/server/auth/reset';
import { createSession, destroySession, getSession } from '../../src/server/auth/session';
import { createUser, getUserByEmail } from '../../src/server/repos/users';

const T0 = new Date('2027-01-10T00:00:00Z');
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);
const days = (n: number) => minutes(n * 24 * 60);
const SITE = 'http://localhost:4321';

let userId: number;

beforeEach(async () => {
	await env.DB.batch(
		['sessions', 'password_resets', 'login_attempts', 'admin_users'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
	);
	userId = await createUser(getDb(env), 'owner@example.com', await hashPassword('correct horse'));
});

describe('attemptLogin', () => {
	it('signs in with the right password, case-insensitive email', async () => {
		const result = await attemptLogin(getDb(env), ' Owner@Example.com ', 'correct horse', 'ip-1', T0);
		expect(result).toEqual({ ok: true, userId });
	});

	it('rejects a wrong password and an unknown email the same way', async () => {
		expect(await attemptLogin(getDb(env), 'owner@example.com', 'wrong', 'ip-1', T0)).toEqual({ ok: false, reason: 'invalid' });
		expect(await attemptLogin(getDb(env), 'nobody@example.com', 'wrong', 'ip-1', T0)).toEqual({ ok: false, reason: 'invalid' });
	});

	it('locks the email for 15 minutes after five failures', async () => {
		const db = getDb(env);
		for (let i = 0; i < 5; i++) await attemptLogin(db, 'owner@example.com', 'wrong', `ip-${i}`, minutes(i));
		expect(await attemptLogin(db, 'owner@example.com', 'correct horse', 'ip-9', minutes(5))).toEqual({ ok: false, reason: 'locked' });
		expect(await attemptLogin(db, 'owner@example.com', 'correct horse', 'ip-9', minutes(4 + 15))).toEqual({ ok: true, userId });
	});

	it('locks an IP after five failures across emails', async () => {
		const db = getDb(env);
		for (let i = 0; i < 5; i++) await attemptLogin(db, `guess${i}@example.com`, 'wrong', 'ip-bad', minutes(i));
		expect(await attemptLogin(db, 'owner@example.com', 'correct horse', 'ip-bad', minutes(5))).toEqual({ ok: false, reason: 'locked' });
		expect(await attemptLogin(db, 'owner@example.com', 'correct horse', 'ip-good', minutes(5))).toEqual({ ok: true, userId });
	});
});

describe('sessions', () => {
	it('sets a secure cookie and stores only the SHA-256 of the token', async () => {
		const { token, cookie } = await createSession(getDb(env), userId, T0);
		expect(cookie).toMatch(/^gb_session=[A-Za-z0-9_-]{43};/);
		for (const attr of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) expect(cookie).toContain(attr);

		const rows = await env.DB.prepare('SELECT id_hash FROM sessions').all<{ id_hash: string }>();
		const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
		const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
		expect(rows.results.map((r) => r.id_hash)).toEqual([hex]);
	});

	it('slides the expiry on use and expires after 14 days without activity', async () => {
		const db = getDb(env);
		const { token } = await createSession(db, userId, T0);
		const header = `other=1; gb_session=${token}`;
		expect(await getSession(db, header, days(13))).toEqual({ userId, token });
		expect(await getSession(db, header, days(26))).toEqual({ userId, token });
		expect(await getSession(db, header, days(41))).toBeNull();
	});

	it('ends a session on sign-out and ignores unknown cookies', async () => {
		const db = getDb(env);
		const { token } = await createSession(db, userId, T0);
		await destroySession(db, token);
		expect(await getSession(db, `gb_session=${token}`, T0)).toBeNull();
		expect(await getSession(db, 'gb_session=made-up', T0)).toBeNull();
		expect(await getSession(db, null, T0)).toBeNull();
	});
});

describe('admin middleware', () => {
	function context(path: string, init: RequestInit = {}) {
		const request = new Request(`${SITE}${path}`, init);
		return {
			request,
			url: new URL(request.url),
			locals: {} as App.Locals,
			redirect: (to: string, status = 302) => new Response(null, { status, headers: { Location: to } }),
		} as unknown as Parameters<typeof onRequest>[0];
	}
	const next = vi.fn(async () => new Response('page'));

	async function signedIn() {
		const { token } = await createSession(getDb(env), userId, new Date());
		return { token, cookie: `gb_session=${token}`, csrf: await csrfToken(token, env.SESSION_SECRET) };
	}

	it('redirects to sign-in without a session', async () => {
		const res = (await onRequest(context('/admin/orders'), next)) as Response;
		expect(res.status).toBe(302);
		expect(res.headers.get('Location')).toBe('/admin/login');
	});

	it('lets the sign-in page through and leaves the public site alone', async () => {
		expect(((await onRequest(context('/admin/login'), next)) as Response).status).toBe(200);
		expect(((await onRequest(context('/order'), next)) as Response).status).toBe(200);
	});

	it('sets locals.admin for a signed-in GET and refreshes the cookie', async () => {
		const s = await signedIn();
		const ctx = context('/admin/orders', { headers: { Cookie: s.cookie } });
		const res = (await onRequest(ctx, next)) as Response;
		expect(res.status).toBe(200);
		expect(ctx.locals.admin).toEqual({ userId, csrf: s.csrf });
		expect(res.headers.get('Set-Cookie')).toContain(`gb_session=${s.token}`);
		expect(res.headers.get('Cache-Control')).toBe('no-store');
	});

	it('rejects an admin POST without a CSRF token', async () => {
		const s = await signedIn();
		const res = (await onRequest(
			context('/admin/menu', { method: 'POST', headers: { Cookie: s.cookie, Origin: SITE, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'name=x' }),
			next,
		)) as Response;
		expect(res.status).toBe(403);
	});

	it('accepts the form field or header token only from the site origin', async () => {
		const s = await signedIn();
		const form = (origin: string) =>
			context('/admin/menu', {
				method: 'POST',
				headers: { Cookie: s.cookie, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' },
				body: new URLSearchParams({ _csrf: s.csrf, name: 'x' }).toString(),
			});
		expect(((await onRequest(form(SITE), next)) as Response).status).toBe(200);
		expect(((await onRequest(form('https://evil.example'), next)) as Response).status).toBe(403);

		const viaHeader = context('/admin/menu', { method: 'POST', headers: { Cookie: s.cookie, Origin: SITE, 'X-CSRF-Token': s.csrf } });
		expect(((await onRequest(viaHeader, next)) as Response).status).toBe(200);
	});

	it('checks the origin of a sign-in POST', async () => {
		const res = (await onRequest(context('/admin/login', { method: 'POST', headers: { Origin: 'https://evil.example' } }), next)) as Response;
		expect(res.status).toBe(403);
	});
});

describe('password reset', () => {
	it('sends a one-time link that works for 30 minutes', async () => {
		const db = getDb(env);
		const links: string[] = [];
		await requestPasswordReset(db, 'OWNER@example.com', T0, async (link) => void links.push(link), SITE);
		expect(links).toHaveLength(1);
		const token = new URL(links[0]).searchParams.get('token')!;
		expect(links[0].startsWith(`${SITE}/admin/reset?token=`)).toBe(true);

		const { token: session } = await createSession(db, userId, T0);
		expect(await resetPassword(db, token, 'a brand new password', minutes(29))).toBe(true);
		expect(await resetPassword(db, token, 'another new password', minutes(29))).toBe(false);

		const user = await getUserByEmail(db, 'owner@example.com');
		expect(await verifyPassword('a brand new password', user!.passwordHash)).toBe(true);
		expect(await getSession(db, `gb_session=${session}`, minutes(29))).toBeNull();
	});

	it('rejects a link after 30 minutes', async () => {
		const db = getDb(env);
		const links: string[] = [];
		await requestPasswordReset(db, 'owner@example.com', T0, async (link) => void links.push(link), SITE);
		const token = new URL(links[0]).searchParams.get('token')!;
		expect(await resetPassword(db, token, 'a brand new password', minutes(31))).toBe(false);
	});

	it('resolves without sending anything for an unknown email', async () => {
		const send = vi.fn(async () => {});
		await expect(requestPasswordReset(getDb(env), 'nobody@example.com', T0, send, SITE)).resolves.toBeUndefined();
		expect(send).not.toHaveBeenCalled();
	});
});

describe('adminInsertSql', () => {
	it('prints an INSERT with a valid hash and escaped email', async () => {
		const sql = await adminInsertSql("o'neil@example.com", 'first password');
		expect(sql).toMatch(/^INSERT INTO admin_users \(email, password_hash\) VALUES \('o''neil@example\.com', 'pbkdf2\$/);
		await env.DB.exec(sql.replace(/\n/g, ' '));
		const user = await getUserByEmail(getDb(env), "o'neil@example.com");
		expect(await verifyPassword('first password', user!.passwordHash)).toBe(true);
	});
});
