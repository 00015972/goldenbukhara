import type { Db } from '../../db/client';
import { checkImage, deleteImage, putImage } from '../media';
import { listMenuItems, listPackages, reorder, upsertMenuItem, upsertPackage, type MenuItem, type Package } from '../repos/catalog';

export const PRICE_ERROR = 'Enter a price in dollars, like 7.50.';
export const CATEGORIES = [
	{ value: 'main', label: 'Main dish' },
	{ value: 'samsa', label: 'Samsa' },
	{ value: 'sweet', label: 'Sweet' },
] as const;
export const UNIT_LABELS = ['portion', 'each'] as const;
export const CATALOG_SAVED: Record<string, string> = {
	dish: 'Dish saved.',
	package: 'Package saved.',
	order: 'Order updated.',
	availability: 'Sold-out setting saved.',
};

export type FieldErrors = Record<string, string>;
export type FormValues = Record<string, string>;
export type SaveResult = { kind: 'saved'; id: number } | { kind: 'invalid'; errors: FieldErrors; values: FormValues };
type MediaEnv = Pick<Cloudflare.Env, 'MEDIA'>;

/** Dollars typed by the owner to cents, or null when not a positive price up to $9,999.99. */
export function parsePriceCents(raw: FormDataEntryValue | null): number | null {
	const text = typeof raw === 'string' ? raw.trim() : '';
	if (!/^\d{1,4}(\.\d{1,2})?$/.test(text)) return null;
	const cents = Math.round(parseFloat(text) * 100);
	return cents > 0 ? cents : null;
}

/** The ids with `id` moved one place up or down; unchanged at either end or when missing. */
export function moveId(ids: number[], id: number, direction: 'up' | 'down'): number[] {
	const from = ids.indexOf(id);
	const to = direction === 'up' ? from - 1 : from + 1;
	if (from < 0 || to < 0 || to >= ids.length) return ids;
	const next = [...ids];
	[next[from], next[to]] = [next[to], next[from]];
	return next;
}

export function slugify(name: string): string {
	return (
		name
			.normalize('NFKD')
			.replace(/[\u0300-\u036f]/g, '')
			.toLowerCase()
			.replace(/&/g, ' and ')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 60) || 'item'
	);
}

function uniqueSlug(base: string, taken: Set<string>): string {
	if (!taken.has(base)) return base;
	for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

const str = (form: FormData, key: string) => {
	const v = form.get(key);
	return typeof v === 'string' ? v.trim() : '';
};
const checked = (form: FormData, key: string) => form.get(key) === 'on';

function text(form: FormData, key: string, label: string, max: number, errors: FieldErrors, required = true): string {
	const value = str(form, key);
	if (required && !value) errors[key] = `Please enter ${label}.`;
	else if (value.length > max) errors[key] = `Please keep ${label} to ${max} characters.`;
	return value;
}

/** The uploaded file, if one was chosen; size 0 means the input was left empty. */
function chosenFile(form: FormData): File | null {
	const v = form.get('photo');
	return v instanceof File && v.size > 0 ? v : null;
}

async function checkPhoto(form: FormData, errors: FieldErrors): Promise<File | null> {
	const file = chosenFile(form);
	if (!file) return null;
	const check = checkImage(new Uint8Array(await file.arrayBuffer()), file.type);
	if (!check.ok) errors.photo = check.error;
	return file;
}

/** Uploads a new photo or honours "Remove photo"; returns the key to save and the key to delete afterwards. */
async function photoChange(env: MediaEnv, form: FormData, file: File | null, current: string | null) {
	if (file) return { key: await putImage(env, file), stale: current };
	if (checked(form, 'remove_photo')) return { key: null, stale: current };
	return { key: current, stale: null };
}

function formValues(form: FormData): FormValues {
	const values: FormValues = {};
	for (const [k, v] of form) if (typeof v === 'string' && k !== '_csrf') values[k] = v;
	return values;
}

export async function saveMenuItemForm(db: Db, env: MediaEnv, existing: MenuItem | null, form: FormData): Promise<SaveResult> {
	const errors: FieldErrors = {};
	const name = text(form, 'name', 'a name', 80, errors);
	const subtitle = text(form, 'subtitle', 'the subtitle', 80, errors, false);
	const description = text(form, 'description', 'a description', 2000, errors);
	const shortDescription = text(form, 'short_description', 'a short description', 300, errors);
	const allergens = text(form, 'allergens', 'the allergens', 300, errors, false);
	const priceCents = parsePriceCents(form.get('price'));
	if (priceCents === null) errors.price = PRICE_ERROR;
	const category = CATEGORIES.find((c) => c.value === str(form, 'category'))?.value;
	if (!category) errors.category = 'Please choose a category.';
	const unitLabel = UNIT_LABELS.find((u) => u === str(form, 'unit_label'));
	if (!unitLabel) errors.unit_label = 'Please choose how the price is counted.';
	const file = await checkPhoto(form, errors);
	if (Object.keys(errors).length > 0 || priceCents === null || !category || !unitLabel) {
		return { kind: 'invalid', errors, values: formValues(form) };
	}

	const all = await listMenuItems(db);
	const photo = await photoChange(env, form, file, existing?.photoKey ?? null);
	const id = await upsertMenuItem(db, {
		id: existing?.id,
		slug: existing?.slug ?? uniqueSlug(slugify(name), new Set(all.map((i) => i.slug))),
		name,
		subtitle: subtitle || null,
		description,
		shortDescription,
		priceCents,
		unitLabel,
		category,
		isVegetarian: checked(form, 'is_vegetarian'),
		allergens: allergens || null,
		photoKey: photo.key,
		isAvailable: checked(form, 'is_available'),
		isVisible: checked(form, 'is_visible'),
		sortOrder: existing?.sortOrder ?? Math.max(-1, ...all.map((i) => i.sortOrder)) + 1,
	});
	await deleteImage(env, photo.stale);
	return { kind: 'saved', id };
}

export async function savePackageForm(db: Db, env: MediaEnv, existing: Package | null, form: FormData): Promise<SaveResult> {
	const errors: FieldErrors = {};
	const name = text(form, 'name', 'a name', 80, errors);
	const contents = text(form, 'contents', 'what is in the package', 300, errors);
	const priceFor3Cents = parsePriceCents(form.get('price_3'));
	if (priceFor3Cents === null) errors.price_3 = PRICE_ERROR;
	const priceFor5Cents = parsePriceCents(form.get('price_5'));
	if (priceFor5Cents === null) errors.price_5 = PRICE_ERROR;
	const file = await checkPhoto(form, errors);
	if (Object.keys(errors).length > 0 || priceFor3Cents === null || priceFor5Cents === null) {
		return { kind: 'invalid', errors, values: formValues(form) };
	}

	const all = await listPackages(db);
	const photo = await photoChange(env, form, file, existing?.photoKey ?? null);
	const id = await upsertPackage(db, {
		id: existing?.id,
		slug: existing?.slug ?? uniqueSlug(slugify(name), new Set(all.map((p) => p.slug))),
		name,
		contents,
		priceFor3Cents,
		priceFor5Cents,
		photoKey: photo.key,
		isVisible: checked(form, 'is_visible'),
		sortOrder: existing?.sortOrder ?? Math.max(-1, ...all.map((p) => p.sortOrder)) + 1,
	});
	await deleteImage(env, photo.stale);
	return { kind: 'saved', id };
}

/** List-page buttons: "Move up" / "Move down" for both lists, and the sold-out switch for dishes. Returns the saved key, or null when nothing applied. */
export async function applyCatalogListAction(db: Db, table: 'menu_items' | 'packages', form: FormData): Promise<string | null> {
	const id = Number(str(form, 'id'));
	const action = str(form, '_action');
	if (!Number.isInteger(id)) return null;
	if (action === 'move') {
		const direction = str(form, 'direction');
		if (direction !== 'up' && direction !== 'down') return null;
		const rows: { id: number; category?: string }[] = table === 'menu_items' ? await listMenuItems(db) : await listPackages(db);
		const target = rows.find((r) => r.id === id);
		if (!target) return null;
		// Home groups dishes by category, so a dish only swaps with its neighbour in the same category.
		const group = rows.filter((r) => r.category === target.category);
		const moved = moveId(group.map((r) => r.id), id, direction);
		let next = 0;
		await reorder(db, table, rows.map((r) => (r.category === target.category ? moved[next++] : r.id)));
		return 'order';
	}
	if (action === 'toggle-available' && table === 'menu_items') {
		const item = (await listMenuItems(db)).find((i) => i.id === id);
		if (!item) return null;
		await upsertMenuItem(db, { ...item, isAvailable: !item.isAvailable });
		return 'availability';
	}
	return null;
}

/** `/admin/<list>/<id>` route param to a number, or null for "new" / junk. */
export function parseIdParam(raw: string | undefined): number | 'new' | null {
	if (raw === 'new') return 'new';
	return raw && /^\d{1,9}$/.test(raw) ? Number(raw) : null;
}
