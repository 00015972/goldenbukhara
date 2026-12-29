import { describe, expect, it, vi } from 'vitest';
import { FakeEmailSender, createEmailSender, customerOrderEmail, passwordResetEmail } from '../../src/server/notify/email';
import { exampleOrder } from './order-fixture';

const NOT_CONFIRMED =
	'Your order is not confirmed yet. We will check availability, quantities and delivery, then contact you to confirm the final price and send payment instructions. We start preparing your food once your order is confirmed and paid.';

const message = { to: 'aziza@example.com', subject: 'Hi', text: 'Text', html: '<p>Text</p>', replyTo: 'owner@example.com' };

describe('customerOrderEmail', () => {
	it('uses the spec subject and confirmation text', () => {
		const email = customerOrderEmail(exampleOrder());
		expect(email.subject).toBe('We received your order request GB-0042');
		expect(email.text).toContain(NOT_CONFIRMED);
		expect(email.text).toContain('2 × Beef Samsa (NZ$7) = NZ$14');
		expect(email.text).toContain('Subtotal: NZ$109');
		expect(email.text).toContain('Collection · Sun 10 Jan 2027 at 12:30');
		expect(email.html).toContain(NOT_CONFIRMED);
	});

	it('escapes customer text in the HTML version', () => {
		const email = customerOrderEmail(exampleOrder({ customerName: '<script>alert(1)</script>' }));
		expect(email.html).not.toContain('<script>');
		expect(email.html).toContain('&lt;script&gt;');
	});
});

describe('passwordResetEmail', () => {
	it('contains the link in both versions', () => {
		const email = passwordResetEmail('https://goldenbukhara.nz/admin/reset?token=abc');
		expect(email.text).toContain('https://goldenbukhara.nz/admin/reset?token=abc');
		expect(email.html).toContain('href="https://goldenbukhara.nz/admin/reset?token=abc"');
	});
});

describe('createEmailSender', () => {
	it('returns a fake sender that records messages', async () => {
		const sender = createEmailSender({ EMAIL_PROVIDER: 'fake', EMAIL_FROM: 'orders@example.com', EMAIL_API_KEY: '' });
		expect(sender).toBeInstanceOf(FakeEmailSender);
		await sender.send(message);
		expect((sender as FakeEmailSender).sent).toEqual([message]);
	});

	it('logs what the fake sender would send, so local orders can be checked', async () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		const sender = createEmailSender({ EMAIL_PROVIDER: 'fake', EMAIL_FROM: 'orders@example.com', EMAIL_API_KEY: '' });
		await sender.send(message);
		expect(log).toHaveBeenCalledTimes(1);
		expect(String(log.mock.calls[0][0])).toContain(`[fake email] to ${message.to}: ${message.subject}`);
		log.mockRestore();
	});

	it('sends through the Cloudflare binding with the business name as sender', async () => {
		const sent: unknown[] = [];
		const SEND_EMAIL = {
			send: async (m: unknown) => {
				sent.push(m);
				return { messageId: 'id' };
			},
		} as unknown as SendEmail;
		const sender = createEmailSender({ EMAIL_PROVIDER: 'cloudflare', EMAIL_FROM: 'orders@example.com', EMAIL_API_KEY: '', SEND_EMAIL });
		await sender.send(message);
		expect(sent).toEqual([
			{
				from: { name: 'Golden Bukhara', email: 'orders@example.com' },
				to: 'aziza@example.com',
				subject: 'Hi',
				text: 'Text',
				html: '<p>Text</p>',
				replyTo: 'owner@example.com',
			},
		]);
	});

	it('posts to Resend with the API key', async () => {
		const calls: { url: string; init?: RequestInit }[] = [];
		const fakeFetch: typeof fetch = async (input, init) => {
			calls.push({ url: String(input), init });
			return Response.json({ id: 'email-id' });
		};
		const sender = createEmailSender({ EMAIL_PROVIDER: 'resend', EMAIL_FROM: 'orders@example.com', EMAIL_API_KEY: 're_key' }, fakeFetch);
		await sender.send(message);

		expect(calls[0].url).toBe('https://api.resend.com/emails');
		expect(new Headers(calls[0].init?.headers).get('Authorization')).toBe('Bearer re_key');
		expect(JSON.parse(String(calls[0].init?.body))).toEqual({
			from: 'Golden Bukhara <orders@example.com>',
			to: ['aziza@example.com'],
			subject: 'Hi',
			text: 'Text',
			html: '<p>Text</p>',
			reply_to: 'owner@example.com',
		});
		expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal); // gives up instead of hanging the background task
	});

	it('calls fetch without a `this`, which the Workers runtime rejects as an illegal invocation', async () => {
		const receivers: unknown[] = [];
		const strictFetch = async function (this: unknown) {
			receivers.push(this);
			return Response.json({ id: 'email-id' });
		} as typeof fetch;
		const sender = createEmailSender({ EMAIL_PROVIDER: 'resend', EMAIL_FROM: 'orders@example.com', EMAIL_API_KEY: 're_key' }, strictFetch);
		await sender.send(message);
		expect(receivers).toEqual([undefined]);
	});

	it('throws when Resend refuses the message', async () => {
		const fakeFetch: typeof fetch = async () => Response.json({ message: 'Invalid from' }, { status: 422 });
		const sender = createEmailSender({ EMAIL_PROVIDER: 'resend', EMAIL_FROM: 'orders@example.com', EMAIL_API_KEY: 're_key' }, fakeFetch);
		await expect(sender.send(message)).rejects.toThrow(/422/);
	});

	it('reports a missing Resend key when sending, not when created', async () => {
		const sender = createEmailSender({ EMAIL_PROVIDER: 'resend', EMAIL_FROM: 'orders@example.com', EMAIL_API_KEY: '' });
		await expect(sender.send(message)).rejects.toThrow('EMAIL_API_KEY is not set');
	});
});
