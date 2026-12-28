import { asc, desc, eq } from 'drizzle-orm';
import { nowIso, type Db } from '../../db/client';
import { reviews } from '../../db/schema';

export type ReviewStatus = 'pending' | 'approved' | 'hidden';
export type Review = typeof reviews.$inferSelect;

export type NewReview = {
	authorName: string;
	context: string | null;
	body: string;
	source: 'website' | 'owner';
	consentToPublish: boolean;
	status?: ReviewStatus;
	sortOrder?: number;
};

export async function insertReview(db: Db, r: NewReview): Promise<number> {
	const [row] = await db
		.insert(reviews)
		.values({ ...r, status: r.status ?? 'pending', sortOrder: r.sortOrder ?? 0 })
		.returning({ id: reviews.id });
	return row.id;
}

/** Newest first, optionally only one status. */
export async function listReviews(db: Db, status?: ReviewStatus): Promise<Review[]> {
	return db
		.select()
		.from(reviews)
		.where(status ? eq(reviews.status, status) : undefined)
		.orderBy(desc(reviews.createdAt), desc(reviews.id));
}

/**
 * Approved reviews for the Home page, by sort order (spec §6), newest first
 * among equals, so a review the owner just approved always appears.
 */
export async function listApprovedReviews(db: Db, limit = 6): Promise<Review[]> {
	return db
		.select()
		.from(reviews)
		.where(eq(reviews.status, 'approved'))
		.orderBy(asc(reviews.sortOrder), desc(reviews.id))
		.limit(limit);
}

export async function setReviewStatus(db: Db, id: number, status: ReviewStatus): Promise<void> {
	await db.update(reviews).set({ status, updatedAt: nowIso() }).where(eq(reviews.id, id));
}

export async function updateReview(
	db: Db,
	id: number,
	patch: Partial<Pick<Review, 'authorName' | 'context' | 'body' | 'sortOrder'>>,
): Promise<void> {
	await db.update(reviews).set({ ...patch, updatedAt: nowIso() }).where(eq(reviews.id, id));
}

export async function deleteReview(db: Db, id: number): Promise<void> {
	await db.delete(reviews).where(eq(reviews.id, id));
}
