export type RateBucket = 'order' | 'review' | 'login' | 'reset';

/**
 * Allows at most `limit` requests per IP hash and bucket within `windowSeconds`.
 * The check and the insert are one statement, so two requests at the same
 * moment cannot both take the last place. Refused requests are not recorded.
 */
export async function allowRequest(
	db: D1Database,
	bucket: RateBucket,
	ipHash: string,
	limit: number,
	windowSeconds: number,
	now: Date,
): Promise<boolean> {
	const at = now.toISOString();
	const since = new Date(now.getTime() - windowSeconds * 1000).toISOString();
	const [, inserted] = await db.batch([
		db.prepare('DELETE FROM rate_events WHERE bucket = ? AND ip_hash = ? AND at <= ?').bind(bucket, ipHash, since),
		db
			.prepare(
				`INSERT INTO rate_events (bucket, ip_hash, at)
				 SELECT ?1, ?2, ?3
				 WHERE (SELECT COUNT(*) FROM rate_events WHERE bucket = ?1 AND ip_hash = ?2 AND at > ?4) < ?5`,
			)
			.bind(bucket, ipHash, at, since, limit),
	]);
	return inserted.meta.changes === 1;
}

/**
 * Whether another request would still fit, without recording one. Lets a
 * caller refuse early and record (with `allowRequest`) only the requests
 * that pass its own checks.
 */
export async function underLimit(
	db: D1Database,
	bucket: RateBucket,
	ipHash: string,
	limit: number,
	windowSeconds: number,
	now: Date,
): Promise<boolean> {
	const since = new Date(now.getTime() - windowSeconds * 1000).toISOString();
	const row = await db
		.prepare('SELECT COUNT(*) AS n FROM rate_events WHERE bucket = ? AND ip_hash = ? AND at > ?')
		.bind(bucket, ipHash, since)
		.first<{ n: number }>();
	return (row?.n ?? 0) < limit;
}
