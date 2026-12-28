import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { allowRequest } from '../../src/server/security/rateLimit';

const now = new Date('2027-01-08T00:00:00Z');
const later = (seconds: number) => new Date(now.getTime() + seconds * 1000);

beforeEach(async () => {
	await env.DB.prepare('DELETE FROM rate_events').run();
});

describe('allowRequest', () => {
	it('allows 5 per hour, refuses the 6th and allows again after the window', async () => {
		const results: boolean[] = [];
		for (let i = 0; i < 6; i++) results.push(await allowRequest(env.DB, 'order', 'ip-a', 5, 3600, later(i)));

		expect(results).toEqual([true, true, true, true, true, false]);
		expect(await allowRequest(env.DB, 'order', 'ip-a', 5, 3600, later(3601))).toBe(true);
	});

	it('keeps buckets and IPs independent', async () => {
		for (let i = 0; i < 5; i++) await allowRequest(env.DB, 'order', 'ip-a', 5, 3600, now);

		expect(await allowRequest(env.DB, 'order', 'ip-a', 5, 3600, now)).toBe(false);
		expect(await allowRequest(env.DB, 'review', 'ip-a', 5, 3600, now)).toBe(true);
		expect(await allowRequest(env.DB, 'order', 'ip-b', 5, 3600, now)).toBe(true);
	});

	it('does not count refused requests', async () => {
		for (let i = 0; i < 8; i++) await allowRequest(env.DB, 'login', 'ip-c', 3, 60, now);
		const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM rate_events WHERE bucket = 'login'").first<{ n: number }>();
		expect(row?.n).toBe(3);
	});
});
