import type { Db } from '../db/client';
import { listMenuItems, listPackages, type MenuItem, type Package } from './repos/catalog';
import { getPageBlocks } from './repos/pageBlocks';
import { listApprovedReviews, type Review } from './repos/reviews';
import { getSettings, type Settings } from './repos/settings';

export type HomeData = {
	items: MenuItem[];
	packages: Package[];
	settings: Settings;
	blocks: Record<string, string>;
	reviews: Review[];
};

/** Everything the Home page shows: visible dishes and packages, settings, page texts and approved reviews. */
export async function loadHomeData(db: Db): Promise<HomeData> {
	const [items, packages, settings, blocks, reviews] = await Promise.all([
		listMenuItems(db, { visibleOnly: true }),
		listPackages(db, { visibleOnly: true }),
		getSettings(db),
		getPageBlocks(db),
		listApprovedReviews(db),
	]);
	return { items, packages, settings, blocks, reviews };
}
