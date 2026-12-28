import { asc, eq } from 'drizzle-orm';
import { nowIso, type Db } from '../../db/client';
import { menuItems, packages } from '../../db/schema';
import type { Catalog } from '../../lib/pricing';

export type MenuItem = {
	id: number;
	slug: string;
	name: string;
	subtitle: string | null;
	description: string;
	shortDescription: string;
	priceCents: number;
	unitLabel: string;
	category: 'main' | 'samsa' | 'sweet';
	isVegetarian: boolean;
	allergens: string | null;
	photoKey: string | null;
	isAvailable: boolean;
	isVisible: boolean;
	sortOrder: number;
};

export type Package = {
	id: number;
	slug: string;
	name: string;
	contents: string;
	priceFor3Cents: number;
	priceFor5Cents: number;
	photoKey: string | null;
	isVisible: boolean;
	sortOrder: number;
};

const menuItemColumns = {
	id: menuItems.id,
	slug: menuItems.slug,
	name: menuItems.name,
	subtitle: menuItems.subtitle,
	description: menuItems.description,
	shortDescription: menuItems.shortDescription,
	priceCents: menuItems.priceCents,
	unitLabel: menuItems.unitLabel,
	category: menuItems.category,
	isVegetarian: menuItems.isVegetarian,
	allergens: menuItems.allergens,
	photoKey: menuItems.photoKey,
	isAvailable: menuItems.isAvailable,
	isVisible: menuItems.isVisible,
	sortOrder: menuItems.sortOrder,
};

const packageColumns = {
	id: packages.id,
	slug: packages.slug,
	name: packages.name,
	contents: packages.contents,
	priceFor3Cents: packages.priceFor3Cents,
	priceFor5Cents: packages.priceFor5Cents,
	photoKey: packages.photoKey,
	isVisible: packages.isVisible,
	sortOrder: packages.sortOrder,
};

export async function listMenuItems(db: Db, opts: { visibleOnly?: boolean } = {}): Promise<MenuItem[]> {
	return db
		.select(menuItemColumns)
		.from(menuItems)
		.where(opts.visibleOnly ? eq(menuItems.isVisible, true) : undefined)
		.orderBy(asc(menuItems.sortOrder), asc(menuItems.id));
}

export async function listPackages(db: Db, opts: { visibleOnly?: boolean } = {}): Promise<Package[]> {
	return db
		.select(packageColumns)
		.from(packages)
		.where(opts.visibleOnly ? eq(packages.isVisible, true) : undefined)
		.orderBy(asc(packages.sortOrder), asc(packages.id));
}

/** Every dish and package, hidden ones included: pricing decides what may be ordered. */
export async function getCatalog(db: Db): Promise<Catalog> {
	const [items, packs] = await Promise.all([listMenuItems(db), listPackages(db)]);
	return {
		items: items.map((i) => ({ id: i.id, name: i.name, priceCents: i.priceCents, isAvailable: i.isAvailable, isVisible: i.isVisible })),
		packages: packs.map((p) => ({
			id: p.id,
			name: p.name,
			priceFor3Cents: p.priceFor3Cents,
			priceFor5Cents: p.priceFor5Cents,
			isVisible: p.isVisible,
		})),
	};
}

export async function upsertMenuItem(db: Db, input: Omit<MenuItem, 'id'> & { id?: number }): Promise<number> {
	const { id, ...values } = input;
	if (id !== undefined) {
		await db.update(menuItems).set({ ...values, updatedAt: nowIso() }).where(eq(menuItems.id, id));
		return id;
	}
	const [row] = await db.insert(menuItems).values(values).returning({ id: menuItems.id });
	return row.id;
}

export async function upsertPackage(db: Db, input: Omit<Package, 'id'> & { id?: number }): Promise<number> {
	const { id, ...values } = input;
	if (id !== undefined) {
		await db.update(packages).set({ ...values, updatedAt: nowIso() }).where(eq(packages.id, id));
		return id;
	}
	const [row] = await db.insert(packages).values(values).returning({ id: packages.id });
	return row.id;
}

/** Sets sort_order to each id's position in `idsInOrder`. */
export async function reorder(db: Db, table: 'menu_items' | 'packages', idsInOrder: number[]): Promise<void> {
	if (idsInOrder.length === 0) return;
	const target = table === 'menu_items' ? menuItems : packages;
	const updatedAt = nowIso();
	const [first, ...rest] = idsInOrder.map((id, index) =>
		db.update(target).set({ sortOrder: index, updatedAt }).where(eq(target.id, id)),
	);
	await db.batch([first, ...rest]);
}
