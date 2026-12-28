import { describe, expect, it } from 'vitest';
import { planMediaUpload } from '../../scripts/media-plan';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9]);

describe('planMediaUpload', () => {
	it('maps named photos to page blocks, and other names to dish or package slugs', async () => {
		const plan = await planMediaUpload(
			[
				{ name: 'kazan.jpg', bytes: JPEG },
				{ name: 'deg-side.jpg', bytes: JPEG },
				{ name: 'logo.png', bytes: PNG },
				{ name: 'oshi-sofi.JPG', bytes: JPEG },
				{ name: 'hero.photo_plov.jpg', bytes: JPEG },
			],
			'2027-01-01T00:00:00.000Z',
		);

		expect(plan.skipped).toEqual([]);
		const byName = Object.fromEntries(plan.uploads.map((u) => [u.name, u]));
		expect(byName['kazan.jpg'].key).toMatch(/^site\/kazan-[0-9a-f]{8}\.jpg$/);
		expect(byName['kazan.jpg'].contentType).toBe('image/jpeg');
		expect(byName['logo.png'].contentType).toBe('image/png');
		expect(byName['oshi-sofi.JPG'].key).toMatch(/^photos\/oshi-sofi-[0-9a-f]{8}\.jpg$/);

		const kazan = byName['kazan.jpg'].key;
		expect(plan.sql).toContain(`UPDATE page_blocks SET value = '${kazan}', updated_at = '2027-01-01T00:00:00.000Z' WHERE key IN ('hero.photo_kazan', 'history.photo_kazan');`);
		expect(plan.sql).toContain(`WHERE key IN ('history.photo_deg_side');`);
		expect(plan.sql).toContain(`WHERE key IN ('site.logo');`);
		expect(plan.sql).toContain(`WHERE key IN ('hero.photo_plov');`);
		const plov = byName['oshi-sofi.JPG'].key;
		expect(plan.sql).toContain(`UPDATE menu_items SET photo_key = '${plov}', updated_at = '2027-01-01T00:00:00.000Z' WHERE slug = 'oshi-sofi';`);
		expect(plan.sql).toContain(`UPDATE packages SET photo_key = '${plov}', updated_at = '2027-01-01T00:00:00.000Z' WHERE slug = 'oshi-sofi';`);
	});

	it('gives a changed photo a new key, so the year-long cache never serves the old one', async () => {
		const a = await planMediaUpload([{ name: 'kazan.jpg', bytes: JPEG }], 'now');
		const b = await planMediaUpload([{ name: 'kazan.jpg', bytes: new Uint8Array([...JPEG, 7]) }], 'now');
		expect(a.uploads[0].key).not.toBe(b.uploads[0].key);
	});

	it('skips files that are not images, hidden files, oversized files and odd names', async () => {
		const plan = await planMediaUpload(
			[
				{ name: '.DS_Store', bytes: new Uint8Array([0]) },
				{ name: 'notes.txt', bytes: new TextEncoder().encode('hi') },
				{ name: 'fake.jpg', bytes: new TextEncoder().encode('<svg/>') },
				{ name: 'Plov Photo.jpg', bytes: JPEG },
				{ name: 'huge.jpg', bytes: (() => { const b = new Uint8Array(5 * 1024 * 1024 + 1); b.set(JPEG); return b; })() },
			],
			'now',
		);
		expect(plan.uploads).toEqual([]);
		expect(plan.skipped.map((s) => s.name)).toEqual(['notes.txt', 'fake.jpg', 'Plov Photo.jpg', 'huge.jpg']);
		expect(plan.skipped[0].reason).toBe('not a .jpg, .png or .webp file');
		expect(plan.skipped[1].reason).toBe('Please upload a JPG, PNG or WebP image.');
		expect(plan.skipped[3].reason).toBe('Images must be 5 MB or smaller.');
		expect(plan.sql).toBe('');
	});
});
