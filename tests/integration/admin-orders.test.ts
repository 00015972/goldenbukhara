import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../src/db/client';
import type { PricedLine } from '../../src/lib/pricing';
import OrderDetail from '../../src/pages/admin/orders/[number].astro';
import OrderList from '../../src/pages/admin/orders/index.astro';
import { applyOrderAction, deleteOldOrders } from '../../src/server/admin/orderActions';
import { getOrderByNumber, insertOrder, listOrders, markAlert, setOrderStatus, type NewOrder } from '../../src/server/repos/orders';

const SITE = 'http://localhost:4321';
const locals = { admin: { userId: 1, csrf: 'test-csrf' } } as App.Locals;
const lines: PricedLine[] = [
	{ kind: 'item', refId: 3, size: null, name: 'Beef Samsa', unitPriceCents: 700, quantity: 2, lineTotalCents: 1400 },
	{ kind: 'package', refId: 1, size: 5, name: 'Bukharian Plov Feast, for 5', unitPriceCents: 9500, quantity: 1, lineTotalCents: 9500 },
];

function order(overrides: Partial<NewOrder> = {}): NewOrder {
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
		specialRequests: 'Please add extra salad.',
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

async function page(component: typeof OrderList, path: string, init: RequestInit = {}, params: Record<string, string> = {}) {
	const container = await AstroContainer.create();
	return container.renderToResponse(component, { request: new Request(`${SITE}${path}`, init), locals, params });
}

const form = (fields: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(fields)) f.set(k, v);
	return f;
};

beforeEach(async () => {
	await env.DB.batch([
		env.DB.prepare('DELETE FROM order_lines'),
		env.DB.prepare('DELETE FROM orders'),
		env.DB.prepare("DELETE FROM sqlite_sequence WHERE name = 'orders'"),
	]);
	await insertOrder(getDb(env), order(), lines);
});

describe('order list', () => {
	it('shows the order number, customer and subtotal', async () => {
		const html = await (await page(OrderList, '/admin/orders')).text();
		expect(html).toContain('GB-0001');
		expect(html).toContain('Aziza Karimova');
		expect(html).toContain('NZ$109');
		expect(html).toContain('href="/admin/orders/GB-0001"');
	});

	it('filters by status and search text', async () => {
		expect(await (await page(OrderList, '/admin/orders?status=paid')).text()).not.toContain('GB-0001');
		expect(await (await page(OrderList, '/admin/orders?q=aziza')).text()).toContain('GB-0001');
		expect(await (await page(OrderList, '/admin/orders?q=nobody')).text()).not.toContain('href="/admin/orders/GB-0001"');
	});

	it('lists new orders first, then the newest', async () => {
		const db = getDb(env);
		const second = await insertOrder(db, order({ customerName: 'Bobur' }), lines);
		await insertOrder(db, order({ customerName: 'Dilnoza' }), lines);
		await setOrderStatus(db, second.id, 'confirmed');
		expect((await listOrders(db)).map((o) => o.number)).toEqual(['GB-0003', 'GB-0001', 'GB-0002']);
	});

	it('marks orders whose alert was not sent', async () => {
		const db = getDb(env);
		const saved = (await getOrderByNumber(db, 'GB-0001'))!;
		await markAlert(db, saved.id, 'telegram', false, 'HTTP 401');
		expect(await (await page(OrderList, '/admin/orders')).text()).toContain('Alert not sent');
	});

	it('marks an order whose alerts never finished, even with no error recorded', async () => {
		const tenMinutesAgo = new Date(Date.now() - 10 * 60_000).toISOString();
		await env.DB.prepare("UPDATE orders SET created_at = ? WHERE number = 'GB-0001'").bind(tenMinutesAgo).run();
		expect(await (await page(OrderList, '/admin/orders')).text()).toContain('Alert not sent');
		expect(await (await page(OrderDetail, '/admin/orders/GB-0001', {}, { number: 'GB-0001' })).text()).toContain('Alert not sent');

		const db = getDb(env);
		const saved = (await getOrderByNumber(db, 'GB-0001'))!;
		await markAlert(db, saved.id, 'telegram', true);
		expect(await (await page(OrderList, '/admin/orders')).text()).toContain('Alert not sent'); // the customer email is still unsent
		await markAlert(db, saved.id, 'email', true);
		expect(await (await page(OrderList, '/admin/orders')).text()).not.toContain('Alert not sent');
	});

	it('does not mark a brand-new order while its alerts are still sending', async () => {
		expect(await (await page(OrderList, '/admin/orders')).text()).not.toContain('Alert not sent');
	});
});

describe('order detail', () => {
	const detail = (init: RequestInit = {}) => page(OrderDetail, '/admin/orders/GB-0001', init, { number: 'GB-0001' });
	const post = (fields: Record<string, string>) =>
		detail({ method: 'POST', body: new URLSearchParams({ _csrf: 'test-csrf', ...fields }), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });

	it('shows the lines, customer links and only the allowed next statuses', async () => {
		const html = await (await detail()).text();
		expect(html).toContain('2 × Beef Samsa');
		expect(html).toContain('Bukharian Plov Feast, for 5');
		expect(html).toContain('href="tel:0211234567"');
		expect(html).toContain('href="mailto:aziza@example.com"');
		expect(html).toContain('Please add extra salad.');
		const buttons = [...html.matchAll(/name="status" value="([a-z]+)"/g)].map((m) => m[1]);
		expect(buttons).toEqual(['confirmed', 'cancelled']);
		expect(html).toContain('>Confirmed</button>');
		expect(html).toContain('>Cancel</button>');
	});

	it('returns 404 for an unknown order', async () => {
		expect((await page(OrderDetail, '/admin/orders/GB-9999', {}, { number: 'GB-9999' })).status).toBe(404);
	});

	it('rejects a status change the order cannot make', async () => {
		const res = await post({ _action: 'status', status: 'paid' });
		expect(res.status).toBe(400);
		expect(await res.text()).toContain('That status change is not allowed');
		expect((await getOrderByNumber(getDb(env), 'GB-0001'))!.status).toBe('new');
	});

	it('changes the status and redirects back', async () => {
		const res = await post({ _action: 'status', status: 'confirmed' });
		expect(res.status).toBe(303);
		expect(res.headers.get('Location')).toBe('/admin/orders/GB-0001?saved=status');
		expect((await getOrderByNumber(getDb(env), 'GB-0001'))!.status).toBe('confirmed');
	});

	it('asks before cancelling an order', async () => {
		const ask = await post({ _action: 'status', status: 'cancelled' });
		expect(ask.status).toBe(200);
		expect(await ask.text()).toContain('Cancel order GB-0001?');
		expect((await getOrderByNumber(getDb(env), 'GB-0001'))!.status).toBe('new');

		const yes = await post({ _action: 'status', status: 'cancelled', confirm: 'yes' });
		expect(yes.status).toBe(303);
		expect((await getOrderByNumber(getDb(env), 'GB-0001'))!.status).toBe('cancelled');
	});

	it('saves private notes', async () => {
		expect((await post({ _action: 'notes', notes: 'Call after 5pm' })).status).toBe(303);
		expect((await getOrderByNumber(getDb(env), 'GB-0001'))!.ownerNotes).toBe('Call after 5pm');
		expect(await (await detail()).text()).toContain('Call after 5pm');
	});

	it('shows the alert badge and resends alerts', async () => {
		const db = getDb(env);
		const saved = (await getOrderByNumber(db, 'GB-0001'))!;
		await markAlert(db, saved.id, 'telegram', false, 'HTTP 401');
		const html = await (await detail()).text();
		expect(html).toContain('Alert not sent');
		expect(html).toContain('value="resend-alert"');

		const resendAlerts = vi.fn(async () => {});
		const result = await applyOrderAction((await getOrderByNumber(db, 'GB-0001'))!, form({ _action: 'resend-alert' }), { db, resendAlerts });
		expect(result).toEqual({ kind: 'saved', key: 'alert' });
		expect(resendAlerts).toHaveBeenCalledWith(saved.id);
	});
});

describe('deleteOldOrders', () => {
	it('asks first, then deletes orders created more than 24 months ago', async () => {
		const db = getDb(env);
		await env.DB.prepare("UPDATE orders SET created_at = '2024-12-01T00:00:00.000Z'").run();
		await insertOrder(db, order({ customerName: 'Recent' }), lines);
		const now = new Date('2027-01-10T00:00:00Z');

		expect(await deleteOldOrders(db, now, false)).toEqual({ kind: 'confirm', count: 1, before: '2025-01-10' });
		expect(await listOrders(db)).toHaveLength(2);
		expect(await deleteOldOrders(db, now, true)).toEqual({ kind: 'deleted', count: 1 });
		expect((await listOrders(db)).map((o) => o.customerName)).toEqual(['Recent']);
	});
});
