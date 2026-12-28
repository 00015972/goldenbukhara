import type { ComponentChildren } from 'preact';
import type { CatalogItem, CatalogPackage, PricedLine } from '../../lib/pricing';

/** A dish as the order page shows it: the pricing fields plus what its card displays. */
export type OrderDish = CatalogItem & {
	subtitle: string | null;
	shortDescription: string;
	unitLabel: string;
	photoUrl: string | null;
	category?: 'main' | 'samsa' | 'sweet';
};

export type OrderPackage = CatalogPackage & { contents: string };

export type OrderCatalog = { items: OrderDish[]; packages: OrderPackage[] };

export type OrderSettings = {
	minOrderCents: number;
	noticeHours: number;
	ordersPaused: boolean;
	ordersPausedMessage: string;
	deliveryText: string;
	collectionText?: string;
};

export type OrderAppProps = {
	catalog: OrderCatalog;
	settings: OrderSettings;
	/** Shown under the Family meal packages heading (page block `order.packages_note`). */
	packagesNote: string;
	turnstileSiteKey: string;
	/** First NZ date the customer may pick: `earliestOrderDate(now, noticeHours)`. */
	minDate: string;
	/** Static page heading from order.astro, hidden once the request is sent. */
	children?: ComponentChildren;
};

/** The `201` body of `POST /api/orders` (Task 6). */
export type OrderCreated = {
	number: string;
	lines: PricedLine[];
	subtotalCents: number;
	fulfilment: 'collection' | 'delivery';
	date: string;
	time: string | null;
};
