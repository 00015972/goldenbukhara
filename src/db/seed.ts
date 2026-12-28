import { seedMenuItems, seedPackages, seedPageBlocks, seedSettings } from './seed-data.ts'; // .ts extension: also run directly by Node in scripts/seed.ts

function q(value: string | number | boolean | null): string {
	if (value === null) return 'NULL';
	if (typeof value === 'boolean') return value ? '1' : '0';
	if (typeof value === 'number') return String(Math.trunc(value));
	return `'${value.replaceAll("'", "''")}'`;
}

/**
 * The seed as SQL statements. Each inserts a row only if its slug or key is
 * missing, so the seed can run again without duplicating rows or overwriting
 * the owner's edits.
 */
export function seedStatements(): string[] {
	const items = seedMenuItems.map(
		(m, i) =>
			`INSERT INTO menu_items (slug, name, subtitle, description, short_description, price_cents, unit_label, category, is_vegetarian, allergens, is_available, is_visible, sort_order) VALUES (${[
				m.slug,
				m.name,
				m.subtitle,
				m.description,
				m.shortDescription,
				m.priceCents,
				m.unitLabel,
				m.category,
				m.isVegetarian,
				m.allergens,
				true,
				true,
				i,
			]
				.map(q)
				.join(', ')}) ON CONFLICT (slug) DO NOTHING;`,
	);
	const packs = seedPackages.map(
		(p, i) =>
			`INSERT INTO packages (slug, name, contents, price_for_3_cents, price_for_5_cents, is_visible, sort_order) VALUES (${[
				p.slug,
				p.name,
				p.contents,
				p.priceFor3Cents,
				p.priceFor5Cents,
				true,
				i,
			]
				.map(q)
				.join(', ')}) ON CONFLICT (slug) DO NOTHING;`,
	);
	const settings = Object.entries(seedSettings).map(
		([key, value]) => `INSERT INTO settings (key, value) VALUES (${q(key)}, ${q(value)}) ON CONFLICT (key) DO NOTHING;`,
	);
	const blocks = seedPageBlocks.map(
		(b) => `INSERT INTO page_blocks (key, kind, value) VALUES (${q(b.key)}, ${q(b.kind)}, ${q(b.value)}) ON CONFLICT (key) DO NOTHING;`,
	);
	return [...items, ...packs, ...settings, ...blocks];
}

/** Adds the initial content (spec §10). Safe to run more than once. */
export async function seedDatabase(db: D1Database): Promise<void> {
	await db.batch(seedStatements().map((s) => db.prepare(s)));
}
