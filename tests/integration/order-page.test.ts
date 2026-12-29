import preactRenderer from '@astrojs/preact/server.js';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../../src/db/client';
import { seedDatabase } from '../../src/db/seed';
import { earliestOrderDate } from '../../src/lib/rules';
import OrderPage from '../../src/pages/order.astro';
import ReviewPage from '../../src/pages/review.astro';
import { updateSettings } from '../../src/server/repos/settings';

async function render(page: typeof OrderPage): Promise<string> {
	// Registered by hand: astro:container's loadRenderers needs Vite, which the Workers pool lacks.
	const container = await AstroContainer.create();
	container.addServerRenderer({ name: '@astrojs/preact', renderer: preactRenderer });
	container.addClientRenderer({ name: '@astrojs/preact', entrypoint: '@astrojs/preact/client.js' });
	return container.renderToString(page);
}

beforeEach(async () => {
	await env.DB.batch([env.DB.prepare('DELETE FROM menu_items'), env.DB.prepare('DELETE FROM packages'), env.DB.prepare('DELETE FROM settings')]);
	await seedDatabase(env.DB);
});

describe('/order', () => {
	it('server-renders the dishes, packages and the date minimum', async () => {
		const before = earliestOrderDate(new Date(), 48);
		const html = await render(OrderPage);
		const after = earliestOrderDate(new Date(), 48);

		expect(html).toContain('Build Your Own Order');
		expect(html).toContain('Oshi Sofi');
		expect(html).toContain('Add for 3 · NZ$57');
		expect(html).toContain('spinach &amp; cheese is NZ$2 extra per piece');
		expect(html).toMatch(new RegExp(`min="(${before}|${after})"`));
		expect(html).toContain('Request order');
	});

	it('shows the paused message instead of the form', async () => {
		await updateSettings(getDb(env), { ordersPaused: true, ordersPausedMessage: 'Back on Monday.' });
		const html = await render(OrderPage);
		expect(html).toContain('Back on Monday.');
		expect(html).not.toContain('Request order');
	});
});

describe('/review', () => {
	it('renders the review form with the consent text', async () => {
		const html = await render(ReviewPage);
		expect(html).toContain('Leave a review');
		expect(html).toContain('Golden Bukhara may publish my review with my first name');
		expect(html).toContain('maxlength="600"');
	});
});
