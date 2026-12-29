import preactRenderer from '@astrojs/preact/server.js';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../../src/db/client';
import { seedDatabase } from '../../src/db/seed';
import { earliestOrderDate } from '../../src/lib/rules';
import Account from '../../src/pages/admin/account.astro';
import Content from '../../src/pages/admin/content.astro';
import ReviewList from '../../src/pages/admin/reviews/index.astro';
import ReviewNew from '../../src/pages/admin/reviews/new.astro';
import Rules from '../../src/pages/admin/rules.astro';
import Home from '../../src/pages/index.astro';
import OrderPage from '../../src/pages/order.astro';
import { parseConditions, sendTestTelegram, TEST_TELEGRAM_TEXT } from '../../src/server/admin/settingsForms';
import { hashPassword, verifyPassword } from '../../src/server/auth/password';
import { newPasswordError } from '../../src/server/auth/passwordRules';
import { createSession, getSession, sessionCookie } from '../../src/server/auth/session';
import { FakeEmailSender } from '../../src/server/notify/email';
import { createOrderRequest } from '../../src/server/orders/createOrder';
import { listMenuItems } from '../../src/server/repos/catalog';
import { getPageBlocks } from '../../src/server/repos/pageBlocks';
import { insertReview, listReviews } from '../../src/server/repos/reviews';
import { getSettings } from '../../src/server/repos/settings';
import { createUser, getUserById } from '../../src/server/repos/users';

const SITE = 'http://localhost';
const db = () => getDb(env);
let userId = 0;
let locals: App.Locals;

async function container() {
	const c = await AstroContainer.create();
	c.addServerRenderer({ name: '@astrojs/preact', renderer: preactRenderer });
	c.addClientRenderer({ name: '@astrojs/preact', entrypoint: '@astrojs/preact/client.js' });
	return c;
}
async function page(component: typeof Rules, path: string, fields?: Record<string, string>) {
	let init: RequestInit = {};
	if (fields) {
		const body = new FormData();
		body.set('_csrf', 'test-csrf');
		for (const [k, v] of Object.entries(fields)) body.set(k, v);
		init = { method: 'POST', body };
	}
	return (await container()).renderToResponse(component, { request: new Request(`${SITE}${path}`, init), locals });
}
const render = async (component: typeof Home) => (await container()).renderToString(component);

/** The rules form as the page renders it, so a test changes one field and posts the rest unchanged. */
async function rulesFields(overrides: Record<string, string | undefined>): Promise<Record<string, string>> {
	const s = await getSettings(db());
	const fields: Record<string, string | undefined> = {
		min_order: (s.minOrderCents / 100).toFixed(2),
		min_order_exempt_with_package: s.minOrderExemptWithPackage ? 'on' : undefined,
		notice_hours: String(s.noticeHours),
		orders_paused: s.ordersPaused ? 'on' : undefined,
		orders_paused_message: s.ordersPausedMessage,
		collection_text: s.collectionText,
		delivery_text: s.deliveryText,
		order_conditions: s.orderConditions.join('\n'),
		telegram_chat_id: s.telegramChatId ?? '',
		owner_notification_email: s.ownerNotificationEmail ?? '',
		...overrides,
	};
	return Object.fromEntries(Object.entries(fields).filter((e): e is [string, string] => e[1] !== undefined));
}

async function orderAttempt(lines: unknown[]) {
	const samsa = (await listMenuItems(db())).find((i) => i.slug === 'beef-samsa')!;
	return createOrderRequest(
		{
			clientRequestId: crypto.randomUUID(),
			lines: lines.length ? lines : [{ kind: 'item', id: samsa.id, quantity: 5 }],
			customer: { name: 'Aziza Karimova', phone: '021 123 4567', email: 'aziza@example.com' },
			fulfilment: 'collection',
			date: '2027-03-15',
			time: '12:30',
			turnstileToken: 'ok',
		},
		{
			db: env.DB,
			settings: await getSettings(db()),
			now: new Date('2027-03-01T00:00:00Z'),
			ip: '203.0.113.77',
			env,
			verify: async () => true,
			waitUntil: () => undefined,
			email: new FakeEmailSender(),
			telegram: async () => undefined,
		},
	);
}

beforeEach(async () => {
	await env.DB.batch(
		['menu_items', 'packages', 'settings', 'page_blocks', 'reviews', 'sessions', 'admin_users', 'orders', 'order_lines', 'rate_events'].map((t) =>
			env.DB.prepare(`DELETE FROM ${t}`),
		),
	);
	await seedDatabase(env.DB);
	userId = await createUser(db(), 'owner@example.com', await hashPassword('the current password'));
	locals = { admin: { userId, csrf: 'test-csrf' } } as App.Locals;
});

describe('admin reviews', () => {
	it('approving a pending review shows it on Home, and hiding removes it', async () => {
		const id = await insertReview(db(), { authorName: 'Dilnoza R.', context: null, body: 'Wonderful plov.', source: 'website', consentToPublish: true });
		const pendingTab = await (await page(ReviewList, '/admin/reviews')).text();
		expect(pendingTab).toContain('Wonderful plov.');

		const res = await page(ReviewList, '/admin/reviews', { _action: 'approve', id: String(id) });
		expect(res.status).toBe(303);
		expect(res.headers.get('Location')).toBe('/admin/reviews?tab=pending&saved=1');
		expect(await render(Home)).toContain('Wonderful plov.');

		await page(ReviewList, '/admin/reviews?tab=approved', { _action: 'hide', id: String(id) });
		expect(await render(Home)).not.toContain('Wonderful plov.');
		expect(await (await page(ReviewList, '/admin/reviews?tab=hidden')).text()).toContain('Wonderful plov.');
	});

	it('edits the text of a review', async () => {
		const id = await insertReview(db(), { authorName: 'Dilnoza R.', context: null, body: 'Wonderfull plov.', source: 'website', consentToPublish: true });
		const res = await page(ReviewList, '/admin/reviews', { _action: 'edit', id: String(id), author_name: 'Dilnoza R.', context: 'Birthday', body: 'Wonderful plov.' });
		expect(res.status).toBe(303);
		const [review] = await listReviews(db());
		expect([review.body, review.context]).toEqual(['Wonderful plov.', 'Birthday']);

		const bad = await page(ReviewList, '/admin/reviews', { _action: 'edit', id: String(id), author_name: '', context: '', body: 'x'.repeat(601) });
		expect(bad.status).toBe(400);
		expect((await listReviews(db()))[0].body).toBe('Wonderful plov.');
	});

	it('asks before deleting a review', async () => {
		const id = await insertReview(db(), { authorName: 'Dilnoza R.', context: null, body: 'Wonderful plov.', source: 'website', consentToPublish: true });
		const ask = await page(ReviewList, '/admin/reviews', { _action: 'delete', id: String(id) });
		expect(ask.status).toBe(200);
		expect(await ask.text()).toContain('Delete the review by Dilnoza R.?');
		expect(await listReviews(db())).toHaveLength(1);

		const done = await page(ReviewList, '/admin/reviews', { _action: 'delete', id: String(id), confirm: 'yes' });
		expect(done.status).toBe(303);
		expect(await listReviews(db())).toHaveLength(0);
	});

	it('adds a review only with the consent box ticked, stored as the owner’s', async () => {
		const fields = { author_name: 'Sardor T.', context: 'Market day', body: 'Best samsa in town.' };
		const refused = await page(ReviewNew, '/admin/reviews/new', fields);
		expect(refused.status).toBe(400);
		const html = await refused.text();
		expect(html).toContain('id="err-consent"');
		expect(html).toContain('value="Sardor T."');
		expect(await listReviews(db())).toHaveLength(0);

		const ok = await page(ReviewNew, '/admin/reviews/new', { ...fields, consent: 'on' });
		expect(ok.status).toBe(303);
		const [review] = await listReviews(db());
		expect(review).toMatchObject({ authorName: 'Sardor T.', source: 'owner', consentToPublish: true, status: 'approved' });
		expect(await render(Home)).toContain('Best samsa in town.');
	});
});

describe('admin order rules', () => {
	it('a NZ$40 minimum changes the order API error', async () => {
		const res = await page(Rules, '/admin/rules', await rulesFields({ min_order: '40' }));
		expect(res.status).toBe(303);
		expect(res.headers.get('Location')).toBe('/admin/rules?saved=1');
		expect((await getSettings(db())).minOrderCents).toBe(4000);
		const result = await orderAttempt([]);
		expect(result.status).toBe(400);
		expect(JSON.stringify(result.body)).toContain('at least NZ$40.');
	});

	it('pausing orders shows the message on /order and the API answers 409', async () => {
		await page(Rules, '/admin/rules', await rulesFields({ orders_paused: 'on', orders_paused_message: 'Closed for Eid, back on Monday.' }));
		expect(await render(OrderPage)).toContain('Closed for Eid, back on Monday.');
		expect((await orderAttempt([])).status).toBe(409);
	});

	it('72 notice hours move the earliest date on /order', async () => {
		await page(Rules, '/admin/rules', await rulesFields({ notice_hours: '72' }));
		const before = earliestOrderDate(new Date(), 72);
		const html = await render(OrderPage);
		const after = earliestOrderDate(new Date(), 72);
		expect(html).toMatch(new RegExp(`min="(${before}|${after})"`));
	});

	it('saves the conditions one per line and the optional contacts', async () => {
		await page(Rules, '/admin/rules', await rulesFields({ order_conditions: ' First rule \n\n Second rule ', telegram_chat_id: '-100123', owner_notification_email: 'Owner@Example.com' }));
		const s = await getSettings(db());
		expect(s.orderConditions).toEqual(['First rule', 'Second rule']);
		expect(s.telegramChatId).toBe('-100123');
		expect(s.ownerNotificationEmail).toBe('owner@example.com');
		expect(await render(Home)).toContain('Second rule');
	});

	it('rejects bad values with field errors and saves nothing', async () => {
		const before = await getSettings(db());
		const res = await page(Rules, '/admin/rules', await rulesFields({ min_order: 'lots', notice_hours: '-3', telegram_chat_id: 'my group', owner_notification_email: 'nope' }));
		expect(res.status).toBe(400);
		const html = await res.text();
		for (const id of ['err-min_order', 'err-notice_hours', 'err-telegram_chat_id', 'err-owner_notification_email']) expect(html).toContain(`id="${id}"`);
		expect(await getSettings(db())).toEqual(before);
	});

	it('the test message reports success or the Telegram error', async () => {
		const sent: string[] = [];
		expect(await sendTestTelegram('-100123', async (t) => void sent.push(t))).toEqual({ ok: true, message: 'Test message sent.' });
		expect(sent).toEqual([TEST_TELEGRAM_TEXT]);
		const failing = async () => {
			throw new Error('Telegram sendMessage failed (HTTP 400): Bad Request: chat not found');
		};
		expect(await sendTestTelegram('-100123', failing)).toEqual({ ok: false, message: 'Telegram sendMessage failed (HTTP 400): Bad Request: chat not found' });
		expect(await sendTestTelegram(null, failing)).toEqual({ ok: false, message: 'Please save a Telegram chat ID first.' });
	});

	it('the page shows the test result', async () => {
		const html = await (await page(Rules, '/admin/rules', { _action: 'test-telegram' })).text();
		expect(html).toContain('Please save a Telegram chat ID first.');
	});

	it('parses conditions, dropping blank lines', () => {
		expect(parseConditions('a\r\n\r\n b \n')).toEqual(['a', 'b']);
	});
});

describe('admin page content', () => {
	it('editing story.body changes Our Story on Home', async () => {
		const res = await page(Content, '/admin/content', { section: 'story', 'story.title': 'From Bukhara to Wellington', 'story.body': 'A **new** story.', 'story.highlight': 'Shared with you.' });
		expect(res.status).toBe(303);
		expect(res.headers.get('Location')).toBe('/admin/content?saved=story#story');
		expect((await getPageBlocks(db()))['story.body']).toBe('A **new** story.');
		expect(await render(Home)).toContain('A <strong>new</strong> story.');
	});

	it('refuses an empty required text and leaves the block alone', async () => {
		const before = (await getPageBlocks(db()))['story.title'];
		const res = await page(Content, '/admin/content', { section: 'story', 'story.title': ' ', 'story.body': 'x', 'story.highlight': 'y' });
		expect(res.status).toBe(400);
		expect(await res.text()).toContain('id="err-story-title"');
		expect((await getPageBlocks(db()))['story.title']).toBe(before);
		expect((await getPageBlocks(db()))['story.body']).not.toBe('x');
	});

	it('shows every section with a link to the site', async () => {
		const html = await (await page(Content, '/admin/content')).text();
		for (const title of ['Hero', 'Our Story', 'History', 'Menu', 'Family packages', 'Ordering', 'Allergens']) expect(html).toContain(`>${title}</h2>`);
		expect(html).toContain('href="/#story-h"');
		expect(html).toContain('name="photo:hero.photo_plov"');
	});
});

describe('admin account', () => {
	it('refuses a password change with the wrong current password', async () => {
		const res = await page(Account, '/admin/account', { action: 'password', current: 'not my password', password: 'a long new password', confirm: 'a long new password' });
		expect(res.status).toBe(400);
		expect(await res.text()).toContain('Your current password is incorrect.');
		expect(await verifyPassword('the current password', (await getUserById(db(), userId))!.passwordHash)).toBe(true);
	});

	it('needs at least 12 characters', () => {
		expect(newPasswordError('elevenchars', 'elevenchars')).toBe('Please choose a password of at least 12 characters.');
		expect(newPasswordError('twelve chars', 'twelve chars')).toBeNull();
	});

	it('a successful change signs out the other sessions', async () => {
		const other = await createSession(db(), userId, new Date());
		const res = await page(Account, '/admin/account', { action: 'password', current: 'the current password', password: 'a long new password', confirm: 'a long new password' });
		expect(res.status).toBe(303);
		expect(await getSession(db(), sessionCookie(other.token).split(';')[0], new Date())).toBeNull();
		const fresh = res.headers.get('Set-Cookie')!.split(';')[0];
		expect(await getSession(db(), fresh, new Date())).not.toBeNull();
		expect(await verifyPassword('a long new password', (await getUserById(db(), userId))!.passwordHash)).toBe(true);
	});
});
