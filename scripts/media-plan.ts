// Pure planning for `npm run media:upload`: which R2 key each photo in media-src/
// gets, and the SQL that points dishes, packages and page blocks at it.
import { checkImage, type ImageExt } from '../src/server/media.ts';

export type MediaFile = { name: string; bytes: Uint8Array };
export type MediaUpload = { name: string; key: string; contentType: string; bytes: Uint8Array };
export type MediaPlan = { uploads: MediaUpload[]; skipped: { name: string; reason: string }[]; sql: string };

/** Short file names for the site photos (spec §10), each filling one or more page blocks. */
export const PAGE_PHOTO_ALIASES: Record<string, string[]> = {
	kazan: ['hero.photo_kazan', 'history.photo_kazan'],
	'kazan-copper': ['hero.photo_kazan', 'history.photo_kazan'],
	'deg-side': ['history.photo_deg_side'],
	'deg-top': ['history.photo_deg_top'],
	logo: ['site.logo'],
};

const CONTENT_TYPE: Record<ImageExt, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

async function shortHash(bytes: Uint8Array): Promise<string> {
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
	return Array.from(digest.slice(0, 4), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Files named after a page block (`hero.photo_plov.jpg`) or an alias (`kazan.jpg`) fill
 * those blocks; any other `<slug>.jpg` sets the photo of the dish or package with that
 * slug. Keys carry a content hash because /media responses are cached for a year.
 */
export async function planMediaUpload(files: MediaFile[], now: string): Promise<MediaPlan> {
	const uploads: MediaUpload[] = [];
	const skipped: MediaPlan['skipped'] = [];
	const sql: string[] = [];

	for (const file of files) {
		if (file.name.startsWith('.')) continue;
		const match = /^(.+)\.(jpe?g|png|webp)$/i.exec(file.name);
		if (!match) {
			skipped.push({ name: file.name, reason: 'not a .jpg, .png or .webp file' });
			continue;
		}
		const check = checkImage(file.bytes, '');
		if (!check.ok) {
			skipped.push({ name: file.name, reason: check.error });
			continue;
		}
		const base = match[1].toLowerCase();
		const blocks = PAGE_PHOTO_ALIASES[base] ?? (/^[a-z]+\.photo_[a-z_]+$|^site\.logo$/.test(base) ? [base] : null);
		if (!blocks && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(base)) {
			skipped.push({ name: file.name, reason: 'name it after a dish or package slug, e.g. oshi-sofi.jpg' });
			continue;
		}
		const stem = base.replace(/[^a-z0-9-]+/g, '-');
		const key = `${blocks ? 'site' : 'photos'}/${stem}-${await shortHash(file.bytes)}.${check.ext}`;
		uploads.push({ name: file.name, key, contentType: CONTENT_TYPE[check.ext], bytes: file.bytes });
		if (blocks) {
			sql.push(`UPDATE page_blocks SET value = ${quote(key)}, updated_at = ${quote(now)} WHERE key IN (${blocks.map(quote).join(', ')});`);
		} else {
			sql.push(`UPDATE menu_items SET photo_key = ${quote(key)}, updated_at = ${quote(now)} WHERE slug = ${quote(base)};`);
			sql.push(`UPDATE packages SET photo_key = ${quote(key)}, updated_at = ${quote(now)} WHERE slug = ${quote(base)};`);
		}
	}
	return { uploads, skipped, sql: sql.join('\n') };
}
