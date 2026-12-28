import { describe, expect, it } from 'vitest';
import { POST } from '../../src/pages/api/orders';

function call(body: string) {
	const request = new Request('http://localhost/api/orders', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.200' },
		body,
	});
	const locals = { cfContext: { waitUntil: () => undefined } };
	return POST({ request, locals } as unknown as Parameters<typeof POST>[0]);
}

describe('POST /api/orders', () => {
	it('answers 400 for a body that is not JSON', async () => {
		const response = await call('not json');
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ errors: { _form: 'Something went wrong with your request. Please refresh the page and try again.' } });
	});

	it('answers 413 for an oversized body', async () => {
		const response = await call(JSON.stringify({ specialRequests: 'x'.repeat(40_000) }));
		expect(response.status).toBe(413);
	});

	it('answers 400 with the Turnstile error when the token is missing', async () => {
		const response = await call(JSON.stringify({ clientRequestId: crypto.randomUUID() }));
		expect(response.status).toBe(400);
		expect(await response.json()).toHaveProperty(['errors', 'turnstile']);
	});
});
