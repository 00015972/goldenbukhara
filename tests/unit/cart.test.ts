import { describe, expect, it } from 'vitest';
import { reconcileCart } from '../../src/lib/cart';
import type { CartLine } from '../../src/lib/pricing';
import { catalogFixture, withSoldOutSamsa } from './fixtures';

const samsa: CartLine = { kind: 'item', id: 3, quantity: 2 };
const feast: CartLine = { kind: 'package', id: 1, size: 5, quantity: 1 };

describe('reconcileCart', () => {
	it('keeps valid lines unchanged with no notices', () => {
		expect(reconcileCart([samsa, feast], catalogFixture())).toEqual({ cart: [samsa, feast], notices: [] });
	});

	it('drops hidden and missing items and packages', () => {
		const cart: CartLine[] = [
			samsa,
			{ kind: 'item', id: 4, quantity: 1 },
			{ kind: 'item', id: 99, quantity: 1 },
			{ kind: 'package', id: 2, size: 3, quantity: 1 },
			{ kind: 'package', id: 98, size: 3, quantity: 1 },
		];
		expect(reconcileCart(cart, catalogFixture())).toEqual({ cart: [samsa], notices: [] });
	});

	it('removes sold-out lines and says so', () => {
		expect(reconcileCart([samsa, feast], withSoldOutSamsa(catalogFixture()))).toEqual({
			cart: [feast],
			notices: ['Beef Samsa is sold out today and was removed from your order.'],
		});
	});
});
