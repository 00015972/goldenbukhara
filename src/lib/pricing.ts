import type { FieldErrors } from './validation';

export type CartLine = { kind: 'item' | 'package'; id: number; size?: 3 | 5; quantity: number };

export type CatalogItem = { id: number; name: string; priceCents: number; isAvailable: boolean; isVisible: boolean };
export type CatalogPackage = { id: number; name: string; priceFor3Cents: number; priceFor5Cents: number; isVisible: boolean };
export type Catalog = { items: CatalogItem[]; packages: CatalogPackage[] };

export type PricedLine = {
	kind: 'item' | 'package';
	refId: number;
	size: 3 | 5 | null;
	name: string;
	unitPriceCents: number;
	quantity: number;
	lineTotalCents: number;
};

export type PriceResult =
	| { ok: true; lines: PricedLine[]; subtotalCents: number; containsPackage: boolean }
	| { ok: false; errors: FieldErrors };

export const NOT_ON_MENU = 'This dish is no longer on the menu. Please remove it from your order.';

export function soldOutError(name: string): string {
	return `${name} is sold out. Please remove it from your order.`;
}

/** Prices a cart from the catalog only; client prices are never read (spec §7, steps 4–5). */
export function priceCart(lines: CartLine[], catalog: Catalog): PriceResult {
	const priced: PricedLine[] = [];
	const errors: FieldErrors = {};

	lines.forEach((line, index) => {
		const key = `lines.${index}`;
		if (line.kind === 'item') {
			const item = catalog.items.find((i) => i.id === line.id && i.isVisible);
			if (!item) {
				errors[key] = NOT_ON_MENU;
				return;
			}
			if (!item.isAvailable) {
				errors[key] = soldOutError(item.name);
				return;
			}
			priced.push({
				kind: 'item',
				refId: item.id,
				size: null,
				name: item.name,
				unitPriceCents: item.priceCents,
				quantity: line.quantity,
				lineTotalCents: item.priceCents * line.quantity,
			});
			return;
		}

		const pkg = catalog.packages.find((p) => p.id === line.id && p.isVisible);
		if (!pkg || (line.size !== 3 && line.size !== 5)) {
			errors[key] = NOT_ON_MENU;
			return;
		}
		const unit = line.size === 3 ? pkg.priceFor3Cents : pkg.priceFor5Cents;
		priced.push({
			kind: 'package',
			refId: pkg.id,
			size: line.size,
			name: `${pkg.name}, for ${line.size}`,
			unitPriceCents: unit,
			quantity: line.quantity,
			lineTotalCents: unit * line.quantity,
		});
	});

	if (Object.keys(errors).length > 0) return { ok: false, errors };
	return {
		ok: true,
		lines: priced,
		subtotalCents: priced.reduce((sum, l) => sum + l.lineTotalCents, 0),
		containsPackage: priced.some((l) => l.kind === 'package'),
	};
}
