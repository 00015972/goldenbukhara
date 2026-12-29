import type { Catalog } from '../../src/lib/pricing';

/** A small catalog: Beef Samsa (id 3, NZ$7) and Bukharian Plov Feast (id 1, NZ$57 for 3, NZ$95 for 5). */
export function catalogFixture(): Catalog {
	return {
		items: [
			{ id: 3, name: 'Beef Samsa', priceCents: 700, isAvailable: true, isVisible: true },
			{ id: 4, name: 'Pumpkin Samsa', priceCents: 650, isAvailable: true, isVisible: false },
		],
		packages: [
			{ id: 1, name: 'Bukharian Plov Feast', priceFor3Cents: 5700, priceFor5Cents: 9500, isVisible: true },
			{ id: 2, name: 'Hidden Feast', priceFor3Cents: 5000, priceFor5Cents: 8000, isVisible: false },
		],
	};
}

export function withSoldOutSamsa(catalog: Catalog): Catalog {
	return { ...catalog, items: catalog.items.map((i) => (i.id === 3 ? { ...i, isAvailable: false } : i)) };
}
