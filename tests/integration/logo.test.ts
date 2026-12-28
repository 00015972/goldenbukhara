import preactRenderer from '@astrojs/preact/server.js';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../src/db/seed';
import Admin from '../../src/layouts/Admin.astro';
import Home from '../../src/pages/index.astro';
import OrderPage from '../../src/pages/order.astro';
import Privacy from '../../src/pages/privacy.astro';
import ReviewPage from '../../src/pages/review.astro';

const PUBLIC_PAGES = { Home, OrderPage, Privacy, ReviewPage };
const ICONS = ['/favicon-32.png', '/favicon-512.png', '/apple-touch-icon.png'];

async function render(page: typeof Home, props: Record<string, unknown> = {}): Promise<string> {
	const container = await AstroContainer.create();
	container.addServerRenderer({ name: '@astrojs/preact', renderer: preactRenderer });
	container.addClientRenderer({ name: '@astrojs/preact', entrypoint: '@astrojs/preact/client.js' });
	return container.renderToString(page, { props });
}

beforeEach(async () => {
	await env.DB.batch(['menu_items', 'packages', 'settings', 'page_blocks'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
	await seedDatabase(env.DB);
});

describe('logo', () => {
	it('is the browser-tab icon on public and admin pages', async () => {
		const pages = [...(await Promise.all(Object.values(PUBLIC_PAGES).map((page) => render(page)))), await render(Admin as typeof Home, { title: 'Orders' })];
		for (const html of pages) {
			for (const icon of ICONS) expect(html).toContain(`href="${icon}"`);
			expect(html).not.toContain('favicon.svg');
		}
	});

	it('is in the header and footer, and is the picture shown when a page is shared', async () => {
		await env.DB.prepare("UPDATE page_blocks SET value = 'site/logo-test.png' WHERE key = 'site.logo'").run();
		for (const [name, page] of Object.entries(PUBLIC_PAGES)) {
			const html = await render(page);
			expect(html.match(/<img src="\/media\/site\/logo-test\.png"/g), name).toHaveLength(2);
			expect(html, name).toMatch(/<meta property="og:image" content="https?:\/\/[^"/]+\/media\/site\/logo-test\.png"/);
			expect(html, name).toContain('<meta name="twitter:card" content="summary"');
		}
	});

	it('leaves the sharing picture out until a logo is uploaded', async () => {
		expect(await render(Home)).not.toContain('og:image');
	});
});
