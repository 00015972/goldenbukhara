import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { getDb } from '../../src/db/client';
import { seedDatabase } from '../../src/db/seed';
import { listMenuItems, listPackages } from '../../src/server/repos/catalog';
import { getPageBlocks } from '../../src/server/repos/pageBlocks';
import { getSettings } from '../../src/server/repos/settings';

describe('seedDatabase', () => {
	it('adds the seven dishes in menu order', async () => {
		await seedDatabase(env.DB);
		const items = await listMenuItems(getDb(env), { visibleOnly: true });

		expect(items.map((i) => i.priceCents)).toEqual([1500, 300, 700, 500, 500, 700, 400]);
		expect(items[0]).toMatchObject({ name: 'Oshi Sofi', subtitle: 'Bukharian Plov', unitLabel: 'portion', category: 'main' });
		expect(items.find((i) => i.slug === 'beef-samsa')?.allergens).toBeNull();
		expect(items.find((i) => i.slug === 'pakhlava')?.allergens).toBe('Contains walnuts (tree nuts). Other allergens to confirm.');
		expect(items.filter((i) => i.isVegetarian).map((i) => i.slug)).toEqual(['pumpkin-samsa', 'potato-samsa', 'spinach-cheese-samsa']);
	});

	it('adds the five family packages with both prices', async () => {
		await seedDatabase(env.DB);
		const packs = await listPackages(getDb(env));

		expect(packs.map((p) => p.priceFor3Cents)).toEqual([5700, 4800, 5400, 4200, 4800]);
		expect(packs.map((p) => p.priceFor5Cents)).toEqual([9500, 8000, 9000, 7000, 8000]);
	});

	it('stores the default settings', async () => {
		await seedDatabase(env.DB);
		const settings = await getSettings(getDb(env));

		expect(settings).toMatchObject({ minOrderCents: 5000, minOrderExemptWithPackage: true, noticeHours: 48, ordersPaused: false });
		expect(settings.telegramChatId).toBeNull();
		expect(settings.orderConditions).toHaveLength(6);
	});

	it('stores the page texts with italics as Markdown', async () => {
		await seedDatabase(env.DB);
		const blocks = await getPageBlocks(getDb(env));

		expect(blocks['history.body']).toContain('*Kampir Devor*');
		expect(blocks['story.highlight']).toBe('Born in Bukhara. Prepared in Wellington. Shared with you.');
	});

	it('can run twice without duplicating or overwriting owner edits', async () => {
		await seedDatabase(env.DB);
		await env.DB.prepare("UPDATE menu_items SET price_cents = 1600 WHERE slug = 'oshi-sofi'").run();
		await seedDatabase(env.DB);
		const items = await listMenuItems(getDb(env));

		expect(items).toHaveLength(7);
		expect(items[0].priceCents).toBe(1600);
	});
});
