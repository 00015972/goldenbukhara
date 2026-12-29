import preactRenderer from '@astrojs/preact/server.js';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../../src/db/client';
import { seedDatabase } from '../../src/db/seed';
import MenuEdit from '../../src/pages/admin/menu/[id].astro';
import MenuList from '../../src/pages/admin/menu/index.astro';
import PackageEdit from '../../src/pages/admin/packages/[id].astro';
import PackageList from '../../src/pages/admin/packages/index.astro';
import Home from '../../src/pages/index.astro';
import { GET as getMedia } from '../../src/pages/media/[...key]';
import OrderPage from '../../src/pages/order.astro';
import { moveId, parsePriceCents } from '../../src/server/admin/catalogForms';
import { listMenuItems, listPackages, type MenuItem, type Package } from '../../src/server/repos/catalog';

const SITE = 'http://localhost';
const locals = { admin: { userId: 1, csrf: 'test-csrf' } } as App.Locals;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

async function container() {
	const c = await AstroContainer.create();
	c.addServerRenderer({ name: '@astrojs/preact', renderer: preactRenderer });
	c.addClientRenderer({ name: '@astrojs/preact', entrypoint: '@astrojs/preact/client.js' });
	return c;
}

async function page(component: typeof MenuList, path: string, body?: FormData, params: Record<string, string> = {}) {
	const init: RequestInit = body ? { method: 'POST', body } : {};
	return (await container()).renderToResponse(component, { request: new Request(`${SITE}${path}`, init), locals, params });
}

const render = async (component: typeof Home) => (await container()).renderToString(component);
const db = () => getDb(env);
const dish = async (slug: string) => (await listMenuItems(db())).find((i) => i.slug === slug)!;
const pack = async (slug: string) => (await listPackages(db())).find((p) => p.slug === slug)!;

function form(fields: Record<string, string | File | undefined>): FormData {
	const data = new FormData();
	data.set('_csrf', 'test-csrf');
	for (const [k, v] of Object.entries(fields)) if (v !== undefined) data.set(k, v);
	return data;
}

function dishForm(item: MenuItem, overrides: Record<string, string | File | undefined> = {}): FormData {
	return form({
		name: item.name,
		subtitle: item.subtitle ?? '',
		description: item.description,
		short_description: item.shortDescription,
		price: (item.priceCents / 100).toFixed(2),
		unit_label: item.unitLabel,
		category: item.category,
		allergens: item.allergens ?? '',
		is_vegetarian: item.isVegetarian ? 'on' : undefined,
		is_available: item.isAvailable ? 'on' : undefined,
		is_visible: item.isVisible ? 'on' : undefined,
		...overrides,
	});
}

function packageForm(p: Package, overrides: Record<string, string | undefined> = {}): FormData {
	return form({
		name: p.name,
		contents: p.contents,
		price_3: (p.priceFor3Cents / 100).toFixed(2),
		price_5: (p.priceFor5Cents / 100).toFixed(2),
		is_visible: p.isVisible ? 'on' : undefined,
		...overrides,
	});
}

beforeEach(async () => {
	await env.DB.batch([env.DB.prepare('DELETE FROM menu_items'), env.DB.prepare('DELETE FROM packages'), env.DB.prepare('DELETE FROM settings')]);
	await seedDatabase(env.DB);
});

describe('parsePriceCents', () => {
	it('parses dollars to cents and rejects anything else', () => {
		expect(parsePriceCents('7.50')).toBe(750);
		expect(parsePriceCents('15')).toBe(1500);
		expect(parsePriceCents(' 0.1 ')).toBe(10);
		expect(parsePriceCents('4.35')).toBe(435);
		for (const bad of ['abc', '-1', '', '1.234', '12345', '0', '0.00', '$5']) expect(parsePriceCents(bad)).toBeNull();
	});
});

describe('moveId', () => {
	it('moves an id one place up or down, and leaves the ends alone', () => {
		expect(moveId([1, 2, 3], 2, 'up')).toEqual([2, 1, 3]);
		expect(moveId([1, 2, 3], 2, 'down')).toEqual([1, 3, 2]);
		expect(moveId([1, 2, 3], 1, 'up')).toEqual([1, 2, 3]);
		expect(moveId([1, 2, 3], 3, 'down')).toEqual([1, 2, 3]);
		expect(moveId([1, 2, 3], 9, 'up')).toEqual([1, 2, 3]);
	});
});

describe('admin menu', () => {
	it('lists every dish with edit links and flags missing allergens', async () => {
		const html = await (await page(MenuList, '/admin/menu')).text();
		const beef = await dish('beef-samsa');
		expect(html).toContain('Oshi Sofi');
		expect(html).toContain(`href="/admin/menu/${beef.id}"`);
		expect(html.match(/Allergens missing/g)).toHaveLength(1);
		expect(html).toContain('href="/admin/menu/new"');
	});

	it('stores an edited price in cents', async () => {
		const beef = await dish('beef-samsa');
		const res = await page(MenuEdit, `/admin/menu/${beef.id}`, dishForm(beef, { price: '7.50' }), { id: String(beef.id) });
		expect(res.status).toBe(303);
		expect(res.headers.get('Location')).toBe('/admin/menu?saved=dish');
		expect((await dish('beef-samsa')).priceCents).toBe(750);
	});

	it('shows a field error for an invalid price and keeps the old one', async () => {
		const beef = await dish('beef-samsa');
		for (const price of ['abc', '-1']) {
			const res = await page(MenuEdit, `/admin/menu/${beef.id}`, dishForm(beef, { price, name: 'Changed name' }), { id: String(beef.id) });
			expect(res.status).toBe(400);
			const html = await res.text();
			expect(html).toContain('Enter a price in dollars, like 7.50.');
			expect(html).toContain('aria-describedby="err-price"');
			expect(html).toContain('value="Changed name"');
		}
		expect(await dish('beef-samsa')).toEqual(beef);
	});

	it('requires a name, both descriptions and a known category', async () => {
		const beef = await dish('beef-samsa');
		const res = await page(MenuEdit, `/admin/menu/${beef.id}`, dishForm(beef, { name: ' ', description: '', category: 'drink' }), { id: String(beef.id) });
		expect(res.status).toBe(400);
		const html = await res.text();
		expect(html).toContain('id="err-name"');
		expect(html).toContain('id="err-description"');
		expect(html).toContain('id="err-category"');
	});

	it('switches a dish to sold out from the list, and Home labels it', async () => {
		const beef = await dish('beef-samsa');
		const res = await page(MenuList, '/admin/menu', form({ _action: 'toggle-available', id: String(beef.id) }));
		expect(res.status).toBe(303);
		expect((await dish('beef-samsa')).isAvailable).toBe(false);
		expect(await render(Home)).toContain('Sold out today');

		await page(MenuList, '/admin/menu', form({ _action: 'toggle-available', id: String(beef.id) }));
		expect((await dish('beef-samsa')).isAvailable).toBe(true);
	});

	it('saves the checkboxes from the edit form', async () => {
		const beef = await dish('beef-samsa');
		await page(MenuEdit, `/admin/menu/${beef.id}`, dishForm(beef, { is_available: undefined, is_visible: undefined }), { id: String(beef.id) });
		const saved = await dish('beef-samsa');
		expect(saved.isAvailable).toBe(false);
		expect(saved.isVisible).toBe(false);
		expect(await render(Home)).not.toContain('Beef Samsa</');
	});

	it('uploads a photo to R2 and serves it at /media/<key>', async () => {
		const beef = await dish('beef-samsa');
		const photo = new File([PNG], 'samsa.png', { type: 'image/png' });
		const res = await page(MenuEdit, `/admin/menu/${beef.id}`, dishForm(beef, { photo }), { id: String(beef.id) });
		expect(res.status).toBe(303);

		const key = (await dish('beef-samsa')).photoKey!;
		expect(key).toMatch(/^img\/[0-9a-f]{16}\.png$/);
		const media = await getMedia({ params: { key }, request: new Request(`${SITE}/media/${key}`) } as unknown as Parameters<typeof getMedia>[0]);
		expect(media.status).toBe(200);
		expect(new Uint8Array(await media.arrayBuffer())).toEqual(PNG);
	});

	it('rejects a non-image upload with the field error and saves nothing', async () => {
		const beef = await dish('beef-samsa');
		const photo = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'samsa.jpg', { type: 'image/jpeg' });
		const res = await page(MenuEdit, `/admin/menu/${beef.id}`, dishForm(beef, { photo, price: '9' }), { id: String(beef.id) });
		expect(res.status).toBe(400);
		expect(await res.text()).toContain('Please upload a JPG, PNG or WebP image.');
		expect(await dish('beef-samsa')).toEqual(beef);
	});

	it('removes a photo when asked', async () => {
		const beef = await dish('beef-samsa');
		await page(MenuEdit, `/admin/menu/${beef.id}`, dishForm(beef, { photo: new File([PNG], 'a.png', { type: 'image/png' }) }), { id: String(beef.id) });
		const withPhoto = await dish('beef-samsa');
		await page(MenuEdit, `/admin/menu/${beef.id}`, dishForm(withPhoto, { remove_photo: 'on' }), { id: String(beef.id) });
		expect((await dish('beef-samsa')).photoKey).toBeNull();
		expect(await env.MEDIA.get(withPhoto.photoKey!)).toBeNull();
	});

	it('adds a new dish with a slug made from its name', async () => {
		const beef = await dish('beef-samsa');
		const res = await page(MenuEdit, '/admin/menu/new', dishForm(beef, { name: 'Lamb Shashlik', price: '12' }), { id: 'new' });
		expect(res.status).toBe(303);
		const lamb = await dish('lamb-shashlik');
		expect(lamb.priceCents).toBe(1200);
		expect(lamb.sortOrder).toBeGreaterThan(beef.sortOrder);
		expect(await render(Home)).toContain('Lamb Shashlik');

		await page(MenuEdit, '/admin/menu/new', dishForm(beef, { name: 'Lamb Shashlik', price: '13' }), { id: 'new' });
		expect((await dish('lamb-shashlik-2')).priceCents).toBe(1300);
	});

	it('answers 404 for an unknown dish', async () => {
		expect((await page(MenuEdit, '/admin/menu/999', undefined, { id: '999' })).status).toBe(404);
		expect((await page(MenuEdit, '/admin/menu/abc', undefined, { id: 'abc' })).status).toBe(404);
	});

	it('moves a dish up, which changes the order on Home', async () => {
		const before = await render(Home);
		expect(before.indexOf('Pumpkin Samsa')).toBeLessThan(before.indexOf('Potato Samsa'));
		const potato = await dish('potato-samsa');
		const res = await page(MenuList, '/admin/menu', form({ _action: 'move', id: String(potato.id), direction: 'up' }));
		expect(res.status).toBe(303);
		const after = await render(Home);
		expect(after.indexOf('Potato Samsa')).toBeLessThan(after.indexOf('Pumpkin Samsa'));
	});
});

describe('admin packages', () => {
	it('lists the packages with both prices', async () => {
		const html = await (await page(PackageList, '/admin/packages')).text();
		const feast = await pack('bukharian-plov-feast');
		expect(html).toContain('Bukharian Plov Feast');
		expect(html).toContain('NZ$57');
		expect(html).toContain(`href="/admin/packages/${feast.id}"`);
	});

	it('shows an edited For 5 price on Home and on /order', async () => {
		const feast = await pack('bukharian-plov-feast');
		const res = await page(PackageEdit, `/admin/packages/${feast.id}`, packageForm(feast, { price_5: '99' }), { id: String(feast.id) });
		expect(res.status).toBe(303);
		expect(res.headers.get('Location')).toBe('/admin/packages?saved=package');
		expect((await pack('bukharian-plov-feast')).priceFor5Cents).toBe(9900);
		expect(await render(Home)).toContain('NZ$99');
		expect(await render(OrderPage)).toContain('Add for 5 · NZ$99');
	});

	it('rejects a bad For 3 price', async () => {
		const feast = await pack('bukharian-plov-feast');
		const res = await page(PackageEdit, `/admin/packages/${feast.id}`, packageForm(feast, { price_3: 'free' }), { id: String(feast.id) });
		expect(res.status).toBe(400);
		expect(await res.text()).toContain('id="err-price_3"');
		expect(await pack('bukharian-plov-feast')).toEqual(feast);
	});

	it('moves a package down', async () => {
		const [first, second] = await listPackages(db());
		await page(PackageList, '/admin/packages', form({ _action: 'move', id: String(first.id), direction: 'down' }));
		const [a, b] = await listPackages(db());
		expect([a.id, b.id]).toEqual([second.id, first.id]);
	});
});
