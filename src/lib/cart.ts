import type { CartLine, Catalog } from './pricing';

/**
 * Brings a saved cart up to date with the current catalog. Lines for hidden or
 * missing dishes and packages are dropped quietly; sold-out dishes are removed
 * with a notice the order page shows.
 */
export function reconcileCart(cart: CartLine[], catalog: Catalog): { cart: CartLine[]; notices: string[] } {
	const kept: CartLine[] = [];
	const notices: string[] = [];

	for (const line of cart) {
		if (line.kind === 'item') {
			const item = catalog.items.find((i) => i.id === line.id && i.isVisible);
			if (!item) continue;
			if (!item.isAvailable) {
				notices.push(`${item.name} is sold out today and was removed from your order.`);
				continue;
			}
			kept.push(line);
			continue;
		}
		const pkg = catalog.packages.find((p) => p.id === line.id && p.isVisible);
		if (!pkg || (line.size !== 3 && line.size !== 5)) continue;
		kept.push(line);
	}

	return { cart: kept, notices };
}
