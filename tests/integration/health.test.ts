import { describe, expect, it } from 'vitest';
import { GET } from '../../src/pages/health';

describe('GET /health', () => {
	it('returns ok and can query D1', async () => {
		const context = { request: new Request('http://localhost/health') } as Parameters<typeof GET>[0];
		const response = await GET(context);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true, db: 1 });
	});
});
