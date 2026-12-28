import { describe, expect, it } from 'vitest';
import { hashIp } from '../../src/server/security/ipHash';
import { verifyTurnstile } from '../../src/server/security/turnstile';

describe('verifyTurnstile', () => {
	it('posts the secret, token and IP to siteverify and accepts success', async () => {
		let body: FormData | undefined;
		let url = '';
		const fakeFetch: typeof fetch = async (input, init) => {
			url = String(input);
			body = init?.body as FormData;
			return Response.json({ success: true });
		};

		expect(await verifyTurnstile('token', 'secret', '203.0.113.7', fakeFetch)).toBe(true);
		expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
		expect(body?.get('secret')).toBe('secret');
		expect(body?.get('response')).toBe('token');
		expect(body?.get('remoteip')).toBe('203.0.113.7');
	});

	it('refuses a failed check', async () => {
		const fakeFetch: typeof fetch = async () => Response.json({ success: false, 'error-codes': ['invalid-input-response'] });
		expect(await verifyTurnstile('token', 'secret', '203.0.113.7', fakeFetch)).toBe(false);
	});

	it('refuses when the check cannot be reached', async () => {
		const fakeFetch: typeof fetch = async () => {
			throw new TypeError('network down');
		};
		expect(await verifyTurnstile('token', 'secret', '203.0.113.7', fakeFetch)).toBe(false);
	});
});

describe('hashIp', () => {
	it('gives a stable salted SHA-256 hex digest', async () => {
		const a = await hashIp('203.0.113.7', 'salt');
		expect(a).toMatch(/^[0-9a-f]{64}$/);
		expect(await hashIp('203.0.113.7', 'salt')).toBe(a);
		expect(await hashIp('203.0.113.7', 'other')).not.toBe(a);
	});
});
