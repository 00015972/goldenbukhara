import { nowIso, type Db } from '../../db/client';
import { pageBlocks } from '../../db/schema';

/** All page texts and image keys, by block key (e.g. `story.body`). */
export async function getPageBlocks(db: Db): Promise<Record<string, string>> {
	const rows = await db.select({ key: pageBlocks.key, value: pageBlocks.value }).from(pageBlocks);
	return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

/** Sets a block's value. A new key is stored as rich text. */
export async function setPageBlock(db: Db, key: string, value: string): Promise<void> {
	const updatedAt = nowIso();
	await db
		.insert(pageBlocks)
		.values({ key, kind: 'rich_text', value, updatedAt })
		.onConflictDoUpdate({ target: pageBlocks.key, set: { value, updatedAt } });
}
