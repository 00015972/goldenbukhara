import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../../src/db/client';
import { submitReview, type ReviewDeps } from '../../src/server/reviews/submitReview';
import { listApprovedReviews, listReviews } from '../../src/server/repos/reviews';
import { getSettings } from '../../src/server/repos/settings';

const NOW = new Date('2027-01-08T00:00:00Z');
let ipCounter = 0;

async function harness(verify = true) {
	const telegramTexts: string[] = [];
	const pending: Promise<unknown>[] = [];
	ipCounter += 1;
	const deps: ReviewDeps = {
		db: env.DB,
		settings: { ...(await getSettings(getDb(env))), telegramChatId: '-1001' },
		now: NOW,
		ip: `198.51.100.${ipCounter}`,
		env,
		verify: async () => verify,
		waitUntil: (p) => pending.push(p),
		telegram: async (text) => {
			telegramTexts.push(text);
		},
	};
	return { deps, telegramTexts, settle: () => Promise.all(pending) };
}

const valid = { authorName: 'Dilnoza R.', context: 'Family party', body: 'The plov was wonderful.', consent: true, turnstileToken: 't' };

beforeEach(async () => {
	await env.DB.batch([env.DB.prepare('DELETE FROM reviews'), env.DB.prepare('DELETE FROM rate_events')]);
});

describe('submitReview', () => {
	it('stores a pending website review and tells the owner', async () => {
		const h = await harness();
		const result = await submitReview(valid, h.deps);
		await h.settle();

		expect(result).toEqual({ status: 201, body: { ok: true } });
		const [saved] = await listReviews(getDb(env));
		expect(saved).toMatchObject({
			authorName: 'Dilnoza R.',
			context: 'Family party',
			body: 'The plov was wonderful.',
			status: 'pending',
			source: 'website',
			consentToPublish: true,
		});
		expect(h.telegramTexts).toEqual(['New review waiting for approval']);
	});

	it('does not show a pending review on the site', async () => {
		const h = await harness();
		await submitReview(valid, h.deps);
		expect(await listApprovedReviews(getDb(env))).toEqual([]);
	});

	it('requires consent', async () => {
		const h = await harness();
		const result = await submitReview({ ...valid, consent: false }, h.deps);
		expect(result.status).toBe(400);
		expect(result.body).toHaveProperty(['errors', 'consent']);
	});

	it('refuses a body over 600 characters', async () => {
		const h = await harness();
		const result = await submitReview({ ...valid, body: 'a'.repeat(601) }, h.deps);
		expect(result.status).toBe(400);
		expect(result.body).toHaveProperty(['errors', 'body']);
	});

	it('refuses a failed Turnstile check', async () => {
		const h = await harness(false);
		const result = await submitReview(valid, h.deps);
		expect(result.status).toBe(400);
		expect(result.body).toHaveProperty(['errors', 'turnstile']);
	});

	it('allows 3 reviews per IP per day', async () => {
		const h = await harness();
		const statuses: number[] = [];
		for (let i = 0; i < 4; i++) statuses.push((await submitReview(valid, h.deps)).status);
		expect(statuses).toEqual([201, 201, 201, 429]);
	});

	it('does not count invalid submissions toward the limit', async () => {
		const h = await harness();
		for (let i = 0; i < 3; i++) await submitReview({ ...valid, consent: false }, h.deps);
		expect((await submitReview(valid, h.deps)).status).toBe(201);
	});
});
