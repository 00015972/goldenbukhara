import { describe, expect, it } from 'vitest';
import { priceCart, type CartLine } from '../../src/lib/pricing';
import { catalogFixture, withSoldOutSamsa } from './fixtures';

const NOT_ON_MENU = 'This dish is no longer on the menu. Please remove it from your order.';

describe('priceCart', () => {
	it('prices lines from the catalog only', () => {
		const lines: CartLine[] = [
			{ kind: 'item', id: 3, quantity: 2 },
			{ kind: 'package', id: 1, size: 5, quantity: 1 },
		];
		const result = priceCart(lines, catalogFixture());

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.subtotalCents).toBe(10900);
		expect(result.containsPackage).toBe(true);
		expect(result.lines.map((l) => l.lineTotalCents)).toEqual([1400, 9500]);
		expect(result.lines[1]).toEqual({
			kind: 'package',
			refId: 1,
			size: 5,
			name: 'Bukharian Plov Feast, for 5',
			unitPriceCents: 9500,
			quantity: 1,
			lineTotalCents: 9500,
		});
		expect(result.lines[0]).toMatchObject({ refId: 3, size: null, name: 'Beef Samsa', unitPriceCents: 700 });
	});

	it('uses the 3-person price for size 3', () => {
		const result = priceCart([{ kind: 'package', id: 1, size: 3, quantity: 2 }], catalogFixture());
		expect(result.ok && result.subtotalCents).toBe(11400);
		expect(result.ok && result.containsPackage).toBe(true);
	});

	it('rejects hidden and unknown dishes on their line key', () => {
		const result = priceCart(
			[
				{ kind: 'item', id: 3, quantity: 1 },
				{ kind: 'item', id: 4, quantity: 1 },
				{ kind: 'item', id: 99, quantity: 1 },
				{ kind: 'package', id: 2, size: 3, quantity: 1 },
			],
			catalogFixture(),
		);
		expect(result).toEqual({ ok: false, errors: { 'lines.1': NOT_ON_MENU, 'lines.2': NOT_ON_MENU, 'lines.3': NOT_ON_MENU } });
	});

	it('rejects sold-out dishes by name', () => {
		const result = priceCart([{ kind: 'item', id: 3, quantity: 1 }], withSoldOutSamsa(catalogFixture()));
		expect(result).toEqual({ ok: false, errors: { 'lines.0': 'Beef Samsa is sold out. Please remove it from your order.' } });
	});

	it('reports no package for an items-only order', () => {
		const result = priceCart([{ kind: 'item', id: 3, quantity: 1 }], catalogFixture());
		expect(result.ok && result.containsPackage).toBe(false);
	});
});
