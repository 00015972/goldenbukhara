import { describe, expect, it } from 'vitest';
import { TELEGRAM_MAX_LENGTH, formatOrderTelegram, sendTelegram } from '../../src/server/notify/telegram';
import { exampleOrder } from './order-fixture';

const SITE = 'https://goldenbukhara.nz';

describe('formatOrderTelegram', () => {
	it('matches the spec template for a collection order', () => {
		expect(formatOrderTelegram(exampleOrder(), SITE).split('\n')).toEqual([
			'New order request GB-0042',
			'Collection · Sun 10 Jan 2027 at 12:30',
			'',
			'2 × Beef Samsa (NZ$7) = NZ$14',
			'1 × Bukharian Plov Feast, for 5 (NZ$95) = NZ$95',
			'Subtotal: NZ$109',
			'',
			'Name: Aziza Karimova   Phone: 021 123 4567   Email: aziza@example.com',
			'Requests: Please add extra salad.',
			'',
			'Open: https://goldenbukhara.nz/admin/orders/GB-0042',
		]);
	});

	it('adds the address for delivery and leaves out empty requests and time', () => {
		const text = formatOrderTelegram(
			exampleOrder({ fulfilment: 'delivery', deliveryAddress: '12 Cuba Street, Te Aro', specialRequests: null, preferredTime: null }),
			`${SITE}/`,
		);
		const lines = text.split('\n');
		expect(lines[1]).toBe('Delivery · Sun 10 Jan 2027');
		expect(lines).toContain('Address: 12 Cuba Street, Te Aro');
		expect(text).not.toContain('Requests:');
		expect(lines.at(-1)).toBe('Open: https://goldenbukhara.nz/admin/orders/GB-0042');
	});

	it('stays within Telegram’s limit with long requests and many lines', () => {
		const base = exampleOrder().lines[0];
		const lines = Array.from({ length: 14 }, (_, i) => ({ ...base, id: i + 1, nameSnapshot: `Spinach & Cheese Samsa number ${i + 1}` }));
		const text = formatOrderTelegram(exampleOrder({ lines, specialRequests: 'x'.repeat(1000) }), SITE);
		const requests = text.split('\n').find((l) => l.startsWith('Requests: ')) ?? '';

		expect(text.length).toBeLessThanOrEqual(TELEGRAM_MAX_LENGTH);
		expect(requests.endsWith('… (see admin)')).toBe(true);
		expect(requests.length).toBeLessThan(1000);
	});
});

describe('sendTelegram', () => {
	it('posts the chat id and text to the bot API', async () => {
		const calls: { url: string; init?: RequestInit }[] = [];
		const fakeFetch: typeof fetch = async (input, init) => {
			calls.push({ url: String(input), init });
			return Response.json({ ok: true, result: {} });
		};

		await sendTelegram('123:ABC', '-1001', 'Hello', fakeFetch);

		expect(calls).toHaveLength(1);
		expect(calls[0].url).toBe('https://api.telegram.org/bot123:ABC/sendMessage');
		expect(calls[0].init?.method).toBe('POST');
		expect(JSON.parse(String(calls[0].init?.body))).toEqual({ chat_id: '-1001', text: 'Hello' });
		expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal); // gives up instead of hanging the background task
	});

	it('throws when Telegram answers ok: false', async () => {
		const fakeFetch: typeof fetch = async () => Response.json({ ok: false, description: 'Bad Request: chat not found' }, { status: 400 });
		await expect(sendTelegram('123:ABC', '-1001', 'Hello', fakeFetch)).rejects.toThrow(/chat not found/);
	});
});
