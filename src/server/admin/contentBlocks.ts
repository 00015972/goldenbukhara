import type { Db } from '../../db/client';
import { checkImage, deleteImage, putImage } from '../media';
import { getPageBlocks, setPageBlock } from '../repos/pageBlocks';
import type { FieldErrors, FormValues } from './catalogForms';

export type BlockKind = 'text' | 'rich_text' | 'image';
export type ContentBlock = { key: string; label: string; kind: BlockKind };
export type ContentSection = { id: string; title: string; siteLink: string; blocks: ContentBlock[] };

const t = (key: string, label: string): ContentBlock => ({ key, label, kind: 'text' });
const rich = (key: string, label: string): ContentBlock => ({ key, label, kind: 'rich_text' });
const img = (key: string, label: string): ContentBlock => ({ key, label, kind: 'image' });

/** Every page block (spec §5), grouped as on the site. */
export const CONTENT_SECTIONS: ContentSection[] = [
	{
		id: 'hero',
		title: 'Hero',
		siteLink: '/',
		blocks: [
			t('hero.tagline', 'Tagline'),
			img('site.logo', 'Logo (header, footer and sharing)'),
			img('hero.photo_plov', 'Plov photo'),
			img('hero.photo_kazan', 'Kazan photo'),
			img('hero.photo_mantu', 'Mantu photo'),
			img('hero.photo_samsa', 'Samsa photo'),
			img('hero.photo_salad', 'Salad photo'),
		],
	},
	{
		id: 'story',
		title: 'Our Story',
		siteLink: '/#story-h',
		blocks: [t('story.title', 'Title'), rich('story.body', 'Story'), t('story.highlight', 'Highlighted line'), img('story.photo_samsa', 'Samsa photo'), img('story.photo_mantu', 'Mantu photo')],
	},
	{
		id: 'history',
		title: 'History',
		siteLink: '/#history-h',
		blocks: [
			rich('history.body', 'History'),
			t('history.gi_callout', 'GI callout'),
			img('history.photo_kazan', 'Kazan photo'),
			img('history.photo_deg_side', 'Deg photo (side)'),
			img('history.photo_deg_top', 'Deg photo (top)'),
		],
	},
	{
		id: 'menu',
		title: 'Menu',
		siteLink: '/#menu-h',
		blocks: [t('menu.intro', 'Intro'), t('menu.kitchen_note', 'Kitchen note'), img('menu.photo_samsa', 'Samsa tray photo')],
	},
	{
		id: 'packages',
		title: 'Family packages',
		siteLink: '/#packages-h',
		blocks: [t('packages.intro', 'Intro on Home'), t('order.packages_note', 'Note on the order page')],
	},
	{ id: 'ordering', title: 'Ordering', siteLink: '/#order-h', blocks: [rich('ordering.body', 'How ordering works'), t('ordering.highlight', 'Highlighted line')] },
	{ id: 'allergens', title: 'Allergens', siteLink: '/#allergen-h', blocks: [rich('allergen.body', 'Allergen information')] },
];

export const TEXT_MAX: Record<Exclude<BlockKind, 'image'>, number> = { text: 400, rich_text: 5000 };

/** Form ids: `story.body` → `story-body`. */
export const blockId = (key: string) => key.replace(/\./g, '-');

export type ContentResult = { kind: 'saved' } | { kind: 'invalid'; errors: FieldErrors; values: FormValues } | { kind: 'none' };

/** Saves one section's texts and photos together, or nothing when a field is invalid. Errors are keyed by block id. */
export async function saveContentSection(db: Db, env: Pick<Cloudflare.Env, 'MEDIA'>, form: FormData): Promise<ContentResult> {
	const section = CONTENT_SECTIONS.find((s) => s.id === form.get('section'));
	if (!section) return { kind: 'none' };
	const errors: FieldErrors = {};
	const texts: [string, string][] = [];
	const photos: [ContentBlock, File | null][] = [];

	for (const block of section.blocks) {
		if (block.kind === 'image') {
			const file = form.get(`photo:${block.key}`);
			const chosen = file instanceof File && file.size > 0 ? file : null;
			if (chosen) {
				const check = checkImage(new Uint8Array(await chosen.arrayBuffer()), chosen.type);
				if (!check.ok) errors[blockId(block.key)] = check.error;
			}
			photos.push([block, chosen]);
			continue;
		}
		const raw = form.get(block.key);
		const value = (typeof raw === 'string' ? raw : '').replace(/\r\n/g, '\n').trim();
		if (!value) errors[blockId(block.key)] = `Please enter the ${block.label.toLowerCase()}.`;
		else if (value.length > TEXT_MAX[block.kind]) errors[blockId(block.key)] = `Please keep this to ${TEXT_MAX[block.kind]} characters.`;
		texts.push([block.key, value]);
	}

	if (Object.keys(errors).length > 0) {
		const values: FormValues = {};
		for (const [k, v] of form) if (typeof v === 'string' && k !== '_csrf') values[k] = v;
		return { kind: 'invalid', errors, values };
	}

	const current = await getPageBlocks(db);
	const stale: string[] = [];
	for (const [block, file] of photos) {
		const old = current[block.key] || null;
		if (file) {
			texts.push([block.key, await putImage(env, file)]);
			if (old) stale.push(old);
		} else if (form.get(`remove:${block.key}`) === 'on' && old) {
			texts.push([block.key, '']);
			stale.push(old);
		}
	}
	for (const [key, value] of texts) await setPageBlock(db, key, value);
	for (const key of stale) await deleteImage(env, key);
	return { kind: 'saved' };
}
