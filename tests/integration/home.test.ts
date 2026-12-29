import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../../src/db/client';
import { seedDatabase } from '../../src/db/seed';
import Home from '../../src/pages/index.astro';
import { listMenuItems, upsertMenuItem } from '../../src/server/repos/catalog';
import { insertReview, setReviewStatus } from '../../src/server/repos/reviews';

async function render(): Promise<string> {
	const container = await AstroContainer.create();
	return container.renderToString(Home);
}

async function editDish(slug: string, patch: Record<string, unknown>) {
	const db = getDb(env);
	const item = (await listMenuItems(db)).find((i) => i.slug === slug)!;
	await upsertMenuItem(db, { ...item, ...patch });
}

beforeEach(async () => {
	await env.DB.batch([env.DB.prepare('DELETE FROM menu_items'), env.DB.prepare('DELETE FROM packages'), env.DB.prepare('DELETE FROM reviews')]);
	await seedDatabase(env.DB);
});

describe('Home page', () => {
	it('shows the story, history, menu and all family packages', async () => {
		const html = await render();

		expect(html).toContain('From Bukhara to Wellington');
		expect(html).toContain('History');
		expect(html).toContain('<em>Kampir Devor</em>');
		expect(html).toContain('Oshi Sofi');
		expect(html).toContain('NZ$15');
		for (const name of ['Bukharian Plov Feast', 'Mantu Feast', 'Beef Samsa &amp; Sweets', 'Vegetarian Samsa &amp; Sweets', 'Mixed Samsa &amp; Sweets']) {
			expect(html).toContain(name);
		}
		expect(html).toContain('NZ$57');
		expect(html).toContain('NZ$95');
		expect(html).toContain('Catering and larger orders');
		expect(html).toContain('href="/order"');
	});

	it('labels a sold-out dish', async () => {
		expect(await render()).not.toContain('Sold out today');
		await editDish('beef-samsa', { isAvailable: false });
		expect(await render()).toContain('Sold out today');
	});

	it('hides hidden dishes', async () => {
		await editDish('potato-samsa', { isVisible: false });
		expect(await render()).not.toContain('Potato Samsa');
	});

	it('asks customers about allergens when none are listed', async () => {
		expect(await render()).toContain('Please ask us about allergens.');
	});

	it('shows the reviews section only once a review is approved', async () => {
		let html = await render();
		expect(html).not.toContain('id="reviews-h"');
		expect(html).not.toContain('href="/#reviews-h"');

		const db = getDb(env);
		const id = await insertReview(db, { authorName: 'Dilnoza R.', context: 'Family party', body: 'Wonderful plov.', source: 'owner', consentToPublish: true });
		html = await render();
		expect(html).not.toContain('Dilnoza R.');

		await setReviewStatus(db, id, 'approved');
		html = await render();
		expect(html).toContain('id="reviews-h"');
		expect(html).toContain('href="/#reviews-h"');
		expect(html).toContain('Dilnoza R.');
		expect(html).toContain('Wonderful plov.');
	});
});
