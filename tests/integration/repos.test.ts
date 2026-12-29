import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb, type Db } from '../../src/db/client';
import type { PricedLine } from '../../src/lib/pricing';
import { getCatalog, listMenuItems, reorder, upsertMenuItem } from '../../src/server/repos/catalog';
import {
	deleteOrdersOlderThan,
	getOrderByNumber,
	insertOrder,
	listOrders,
	markAlert,
	setOrderNotes,
	setOrderStatus,
	type NewOrder,
} from '../../src/server/repos/orders';
import { getPageBlocks, setPageBlock } from '../../src/server/repos/pageBlocks';
import { insertReview, listApprovedReviews, listReviews, setReviewStatus } from '../../src/server/repos/reviews';
import { getSettings, updateSettings } from '../../src/server/repos/settings';
import { seedDatabase } from '../../src/db/seed';

const lines: PricedLine[] = [
	{ kind: 'item', refId: 3, size: null, name: 'Beef Samsa', unitPriceCents: 700, quantity: 2, lineTotalCents: 1400 },
	{ kind: 'package', refId: 1, size: 5, name: 'Bukharian Plov Feast, for 5', unitPriceCents: 9500, quantity: 1, lineTotalCents: 9500 },
];

function newOrder(overrides: Partial<NewOrder> = {}): NewOrder {
	return {
		clientRequestId: crypto.randomUUID(),
		status: 'new',
		customerName: 'Aziza Karimova',
		customerPhone: '021 123 4567',
		customerEmail: 'aziza@example.com',
		fulfilment: 'collection',
		deliveryAddress: null,
		preferredDate: '2027-01-10',
		preferredTime: '12:30',
		specialRequests: null,
		subtotalCents: 10900,
		containsPackage: true,
		ownerNotes: null,
		telegramSentAt: null,
		customerEmailSentAt: null,
		alertError: null,
		ipHash: 'hash',
		...overrides,
	};
}

async function orderCount(): Promise<number> {
	const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM orders').first<{ n: number }>();
	return row?.n ?? 0;
}

let db: Db;

beforeEach(async () => {
	db = getDb(env);
	await env.DB.prepare('DELETE FROM order_lines').run();
	await env.DB.prepare('DELETE FROM orders').run();
	await env.DB.prepare("DELETE FROM sqlite_sequence WHERE name = 'orders'").run();
});

describe('orders', () => {
	it('numbers orders GB-0001, GB-0002 from their row ids and stores the lines', async () => {
		const first = await insertOrder(db, newOrder(), lines);
		const second = await insertOrder(db, newOrder(), lines);

		expect(first).toMatchObject({ number: 'GB-0001', created: true });
		expect(second).toMatchObject({ number: 'GB-0002', created: true });

		const saved = await getOrderByNumber(db, first.number);
		expect(saved?.lines.map((l) => [l.nameSnapshot, l.lineTotalCents])).toEqual([
			['Beef Samsa', 1400],
			['Bukharian Plov Feast, for 5', 9500],
		]);
	});

	it('never reuses a number after orders are deleted', async () => {
		await insertOrder(db, newOrder(), lines);
		const second = await insertOrder(db, newOrder(), lines);
		await env.DB.prepare('DELETE FROM orders WHERE id = ?').bind(second.id).run();

		expect((await insertOrder(db, newOrder(), lines)).number).toBe('GB-0003');
	});

	it('gives concurrent orders different numbers', async () => {
		const [a, b] = await Promise.all([insertOrder(db, newOrder(), lines), insertOrder(db, newOrder(), lines)]);
		expect(a.number).not.toBe(b.number);
		expect(await orderCount()).toBe(2);
	});

	it('returns the existing order for a repeated clientRequestId', async () => {
		const order = newOrder();
		const first = await insertOrder(db, order, lines);
		const repeat = await insertOrder(db, order, lines);

		expect(repeat).toEqual({ id: first.id, number: first.number, created: false });
		expect(await orderCount()).toBe(1);
		const saved = await getOrderByNumber(db, first.number);
		expect(saved?.lines).toHaveLength(2);
	});

	it('filters the list by status and changes status and notes', async () => {
		const a = await insertOrder(db, newOrder(), lines);
		const b = await insertOrder(db, newOrder({ customerName: 'Bobur' }), lines);
		await setOrderStatus(db, b.id, 'confirmed');
		await setOrderNotes(db, b.id, 'Call after 5pm');

		expect((await listOrders(db, { status: 'new' })).map((o) => o.number)).toEqual([a.number]);
		expect((await listOrders(db, { q: 'bobur' })).map((o) => o.number)).toEqual([b.number]);
		const saved = await getOrderByNumber(db, b.number);
		expect(saved).toMatchObject({ status: 'confirmed', ownerNotes: 'Call after 5pm' });
	});

	it('records alert results', async () => {
		const a = await insertOrder(db, newOrder(), lines);
		await markAlert(db, a.id, 'telegram', false, 'HTTP 401');
		expect(await getOrderByNumber(db, a.number)).toMatchObject({ telegramSentAt: null, alertError: 'telegram: HTTP 401' });

		await markAlert(db, a.id, 'telegram', true);
		const saved = await getOrderByNumber(db, a.number);
		expect(saved?.telegramSentAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
		expect(saved?.alertError).toBeNull();
	});

	it('clears an alert error only when that same alert is sent', async () => {
		const a = await insertOrder(db, newOrder(), lines);
		await markAlert(db, a.id, 'telegram', true);
		await markAlert(db, a.id, 'email', false, 'HTTP 500');
		await markAlert(db, a.id, 'telegram', true);
		expect((await getOrderByNumber(db, a.number))?.alertError).toBe('email: HTTP 500');

		await markAlert(db, a.id, 'email', true);
		expect((await getOrderByNumber(db, a.number))?.alertError).toBeNull();
	});

	it('deletes orders older than a date with their lines', async () => {
		const old = await insertOrder(db, newOrder(), lines);
		await env.DB.prepare("UPDATE orders SET created_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").bind(old.id).run();
		await insertOrder(db, newOrder(), lines);

		expect(await deleteOrdersOlderThan(db, '2021-01-01T00:00:00.000Z')).toBe(1);
		expect(await orderCount()).toBe(1);
		const orphanLines = await env.DB.prepare('SELECT COUNT(*) AS n FROM order_lines WHERE order_id = ?').bind(old.id).first<{ n: number }>();
		expect(orphanLines?.n).toBe(0);
	});
});

describe('reviews', () => {
	it('lists only approved reviews, by sort order', async () => {
		await env.DB.prepare('DELETE FROM reviews').run();
		const base = { context: null, source: 'owner' as const, consentToPublish: true };
		const a = await insertReview(db, { ...base, authorName: 'A', body: 'First', sortOrder: 2 });
		const b = await insertReview(db, { ...base, authorName: 'B', body: 'Second', sortOrder: 1 });
		await insertReview(db, { ...base, authorName: 'C', body: 'Pending', sortOrder: 0 });
		await setReviewStatus(db, a, 'approved');
		await setReviewStatus(db, b, 'approved');

		expect((await listApprovedReviews(db)).map((r) => r.authorName)).toEqual(['B', 'A']);
		expect((await listReviews(db, 'pending')).map((r) => r.authorName)).toEqual(['C']);
	});

	it('shows a newly approved review on Home even when six are already approved', async () => {
		await env.DB.prepare('DELETE FROM reviews').run();
		const base = { context: null, source: 'website' as const, consentToPublish: true, body: 'Delicious' };
		for (let i = 1; i <= 7; i++) await setReviewStatus(db, await insertReview(db, { ...base, authorName: `R${i}` }), 'approved');

		const shown = (await listApprovedReviews(db)).map((r) => r.authorName);
		expect(shown).toHaveLength(6);
		expect(shown[0]).toBe('R7');
		expect(shown).not.toContain('R1');
	});
});

describe('settings, page blocks and catalog', () => {
	beforeEach(async () => {
		await seedDatabase(env.DB);
	});

	it('round-trips a settings change', async () => {
		await updateSettings(db, { ordersPaused: true, telegramChatId: '-100123', orderConditions: ['Only this'] });
		expect(await getSettings(db)).toMatchObject({ ordersPaused: true, telegramChatId: '-100123', orderConditions: ['Only this'] });
		await updateSettings(db, { ordersPaused: false, telegramChatId: null });
		expect(await getSettings(db)).toMatchObject({ ordersPaused: false, telegramChatId: null });
	});

	it('updates a page block', async () => {
		await setPageBlock(db, 'hero.tagline', 'New tagline');
		expect((await getPageBlocks(db))['hero.tagline']).toBe('New tagline');
	});

	it('maps the catalog for pricing, including hidden dishes', async () => {
		const items = await listMenuItems(db);
		const samsa = items.find((i) => i.slug === 'beef-samsa');
		if (!samsa) throw new Error('seed missing');
		await upsertMenuItem(db, { ...samsa, isVisible: false });

		const catalog = await getCatalog(db);
		expect(catalog.items).toHaveLength(7);
		expect(catalog.items.find((i) => i.id === samsa.id)).toEqual({
			id: samsa.id,
			name: 'Beef Samsa',
			priceCents: 700,
			isAvailable: true,
			isVisible: false,
		});
		expect(catalog.packages[0]).toMatchObject({ name: 'Bukharian Plov Feast', priceFor3Cents: 5700, priceFor5Cents: 9500 });
	});

	it('reorders dishes', async () => {
		const ids = (await listMenuItems(db)).map((i) => i.id);
		await reorder(db, 'menu_items', [...ids].reverse());
		expect((await listMenuItems(db)).map((i) => i.id)).toEqual([...ids].reverse());
	});
});
