import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../../src/db/client';
import { seedDatabase } from '../../src/db/seed';
import { sendOrderAlerts } from '../../src/server/orders/alerts';
import { createOrderRequest, type Deps } from '../../src/server/orders/createOrder';
import { FakeEmailSender } from '../../src/server/notify/email';
import { listMenuItems, listPackages, upsertMenuItem } from '../../src/server/repos/catalog';
import { getOrderByNumber } from '../../src/server/repos/orders';
import { getSettings, type Settings } from '../../src/server/repos/settings';
import { createUser } from '../../src/server/repos/users';

const NOW = new Date('2027-01-08T00:00:00Z'); // 13:00 on Fri 8 Jan in NZ

let ids: { samsa: number; plovFeast: number; vegFeast: number };
let ipCounter = 0;

type Harness = {
	deps: Deps;
	telegramTexts: string[];
	email: FakeEmailSender;
	pending: Promise<unknown>[];
	settle: () => Promise<void>;
};

async function harness(overrides: { settings?: Partial<Settings>; verify?: boolean; telegramFails?: number } = {}): Promise<Harness> {
	const telegramTexts: string[] = [];
	const email = new FakeEmailSender();
	const pending: Promise<unknown>[] = [];
	let failuresLeft = overrides.telegramFails ?? 0;
	const settings = { ...(await getSettings(getDb(env))), telegramChatId: '-1001', ...overrides.settings };
	ipCounter += 1;
	const deps: Deps = {
		db: env.DB,
		settings,
		now: NOW,
		ip: `203.0.113.${ipCounter}`,
		env,
		verify: async () => overrides.verify ?? true,
		waitUntil: (p) => pending.push(p),
		email,
		telegram: async (text) => {
			if (failuresLeft > 0) {
				failuresLeft -= 1;
				throw new Error('Telegram sendMessage failed (HTTP 502): Bad Gateway');
			}
			telegramTexts.push(text);
		},
	};
	return {
		deps,
		telegramTexts,
		email,
		pending,
		settle: async () => {
			await Promise.all(pending);
		},
	};
}

function body(overrides: Record<string, unknown> = {}) {
	return {
		clientRequestId: crypto.randomUUID(),
		lines: [
			{ kind: 'item', id: ids.samsa, quantity: 2 },
			{ kind: 'package', id: ids.plovFeast, size: 5, quantity: 1 },
		],
		customer: { name: 'Aziza Karimova', phone: '021 123 4567', email: 'aziza@example.com' },
		fulfilment: 'collection',
		date: '2027-01-11',
		time: '12:30',
		specialRequests: 'Extra salad, please.',
		turnstileToken: 'token',
		...overrides,
	};
}

async function count(table: string): Promise<number> {
	const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>();
	return row?.n ?? 0;
}

beforeEach(async () => {
	await seedDatabase(env.DB);
	await env.DB.batch([
		env.DB.prepare('DELETE FROM order_lines'),
		env.DB.prepare('DELETE FROM orders'),
		env.DB.prepare("DELETE FROM sqlite_sequence WHERE name = 'orders'"),
		env.DB.prepare('DELETE FROM rate_events'),
	]);
	const db = getDb(env);
	const items = await listMenuItems(db);
	const packs = await listPackages(db);
	const idOf = <T extends { slug: string; id: number }>(rows: T[], slug: string) => rows.find((r) => r.slug === slug)!.id;
	ids = { samsa: idOf(items, 'beef-samsa'), plovFeast: idOf(packs, 'bukharian-plov-feast'), vegFeast: idOf(packs, 'vegetarian-samsa-sweets') };
});

describe('createOrderRequest', () => {
	it('stores a valid order, answers 201 and sends both alerts', async () => {
		const h = await harness();
		const result = await createOrderRequest(body(), h.deps);
		await h.settle();

		expect(result.status).toBe(201);
		if (result.status !== 201) return;
		expect(result.body).toMatchObject({ number: 'GB-0001', subtotalCents: 10900, fulfilment: 'collection', date: '2027-01-11', time: '12:30' });
		expect(result.body.lines.map((l) => [l.name, l.unitPriceCents, l.quantity])).toEqual([
			['Beef Samsa', 700, 2],
			['Bukharian Plov Feast, for 5', 9500, 1],
		]);

		const saved = await getOrderByNumber(getDb(env), 'GB-0001');
		expect(saved?.lines.map((l) => [l.nameSnapshot, l.unitPriceCents])).toEqual([
			['Beef Samsa', 700],
			['Bukharian Plov Feast, for 5', 9500],
		]);
		expect(saved?.ipHash).toMatch(/^[0-9a-f]{64}$/);
		expect(h.telegramTexts).toHaveLength(1);
		expect(h.telegramTexts[0]).toContain('New order request GB-0001');
		expect(h.email.sent.map((m) => [m.to, m.subject])).toEqual([['aziza@example.com', 'We received your order request GB-0001']]);
		expect(saved?.telegramSentAt).not.toBeNull();
		expect(saved?.customerEmailSentAt).not.toBeNull();
	});

	it('sets the customer email reply-to to the owner: the notification address, else the admin account', async () => {
		await env.DB.prepare('DELETE FROM admin_users').run();
		await createUser(getDb(env), 'sister@example.com', 'not-a-real-hash');

		const fallback = await harness({ settings: { ownerNotificationEmail: null } });
		await createOrderRequest(body(), fallback.deps);
		await fallback.settle();
		expect(fallback.email.sent.find((m) => m.to === 'aziza@example.com')?.replyTo).toBe('sister@example.com');

		const set = await harness({ settings: { ownerNotificationEmail: 'orders-owner@example.com' } });
		await createOrderRequest(body(), set.deps);
		await set.settle();
		expect(set.email.sent.find((m) => m.to === 'aziza@example.com')?.replyTo).toBe('orders-owner@example.com');
	});

	it('refuses a failed Turnstile check', async () => {
		const h = await harness({ verify: false });
		const result = await createOrderRequest(body(), h.deps);
		expect(result.status).toBe(400);
		expect(result.body).toHaveProperty(['errors', 'turnstile']);
		expect(await count('orders')).toBe(0);
	});

	it('refuses the 6th request in an hour', async () => {
		const h = await harness();
		const statuses: number[] = [];
		for (let i = 0; i < 6; i++) statuses.push((await createOrderRequest(body(), h.deps)).status);
		expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
	});

	it('does not count refused submissions against the hourly limit', async () => {
		const h = await harness();
		for (let i = 0; i < 6; i++) {
			const refused = await createOrderRequest(body({ customer: { name: 'Aziza', phone: '12', email: 'aziza@example.com' } }), h.deps);
			expect(refused.status).toBe(400);
		}
		expect((await createOrderRequest(body(), h.deps)).status).toBe(201);
	});

	it('refuses orders while paused, with the paused message', async () => {
		const h = await harness({ settings: { ordersPaused: true } });
		const result = await createOrderRequest(body(), h.deps);
		expect(result).toEqual({ status: 409, body: { message: 'We are not taking online orders at the moment.' } });
	});

	it('ignores prices sent by the browser', async () => {
		const h = await harness();
		const result = await createOrderRequest(
			body({ lines: [{ kind: 'item', id: ids.samsa, quantity: 2, priceCents: 1 }], subtotalCents: 2, fulfilment: 'collection' }),
			h.deps,
		);
		// 2 × NZ$7 = NZ$14 is under the minimum, which proves the subtotal came from D1, not from the client's NZ$0.02.
		expect(result.status).toBe(400);
		expect(result.body).toEqual({
			errors: { lines: 'Orders of separate dishes need to be at least NZ$50. Add more, or choose a family package.' },
		});
	});

	it('applies the minimum to dishes but not to family packages', async () => {
		const h = await harness();
		const dishes = await createOrderRequest(body({ lines: [{ kind: 'item', id: ids.samsa, quantity: 7 }] }), h.deps);
		expect(dishes.status).toBe(400);
		expect(dishes.body).toHaveProperty(['errors', 'lines']);

		const pack = await createOrderRequest(body({ lines: [{ kind: 'package', id: ids.vegFeast, size: 3, quantity: 1 }] }), h.deps);
		expect(pack.status).toBe(201);
		expect(pack.status === 201 && pack.body.subtotalCents).toBe(4200);
	});

	it('requires an address for delivery', async () => {
		const h = await harness();
		const result = await createOrderRequest(body({ fulfilment: 'delivery' }), h.deps);
		expect(result.status).toBe(400);
		expect(result.body).toHaveProperty(['errors', 'address']);
	});

	it('refuses a time less than 48 hours ahead', async () => {
		const h = await harness();
		const result = await createOrderRequest(body({ date: '2027-01-10', time: '12:00' }), h.deps);
		expect(result).toEqual({ status: 400, body: { errors: { date: 'Please order at least 48 hours ahead. The earliest is Sun 10 Jan, 1:00 pm.' } } });
	});

	it('returns the same order for a repeated submission and alerts once', async () => {
		const h = await harness();
		const request = body();
		const first = await createOrderRequest(request, h.deps);
		const repeat = await createOrderRequest(request, { ...h.deps, verify: async () => false });
		await h.settle();

		expect(first.status).toBe(201);
		expect(repeat).toEqual(first);
		expect(await count('orders')).toBe(1);
		expect(h.telegramTexts).toHaveLength(1);
		expect(h.email.sent).toHaveLength(1);
	});

	it('prices from the current menu, not the price the customer saw', async () => {
		const db = getDb(env);
		const samsa = (await listMenuItems(db)).find((i) => i.id === ids.samsa)!;
		await upsertMenuItem(db, { ...samsa, priceCents: 800 });
		const h = await harness();
		const result = await createOrderRequest(body(), h.deps);

		expect(result.status).toBe(201);
		if (result.status !== 201) return;
		expect(result.body.lines[0].unitPriceCents).toBe(800);
		expect(result.body.subtotalCents).toBe(11100);
	});

	it('emails the owner when Telegram fails twice, and a later resend clears the error', async () => {
		const h = await harness({ settings: { ownerNotificationEmail: 'owner@example.com' }, telegramFails: 2 });
		const result = await createOrderRequest(body(), h.deps);
		await h.settle();

		expect(result.status).toBe(201);
		let saved = await getOrderByNumber(getDb(env), 'GB-0001');
		expect(saved?.telegramSentAt).toBeNull();
		expect(saved?.alertError).toMatch(/^telegram: /);
		const fallback = h.email.sent.find((m) => m.to === 'owner@example.com');
		expect(fallback?.subject).toBe('New order request GB-0001 (Telegram alert failed)');
		expect(fallback?.text).toContain('New order request GB-0001');

		const retry = await harness();
		await sendOrderAlerts(saved!.id, retry.deps);
		saved = await getOrderByNumber(getDb(env), 'GB-0001');
		expect(saved?.alertError).toBeNull();
		expect(saved?.telegramSentAt).not.toBeNull();
		expect(retry.telegramTexts).toHaveLength(1);
		expect(retry.email.sent).toHaveLength(0); // the customer already has their email
	});

	it('never rejects, even when the database fails, so the badge (not a crash) reports it', async () => {
		const h = await harness();
		const broken = { prepare: () => { throw new Error('D1 is unavailable'); } } as unknown as D1Database;
		await expect(sendOrderAlerts(1, { ...h.deps, db: broken })).resolves.toBeUndefined();
	});
});
