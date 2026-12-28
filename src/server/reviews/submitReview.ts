import { getDb } from '../../db/client';
import { reviewSchema, zodToFieldErrors, type FieldErrors } from '../../lib/validation';
import type { Deps } from '../orders/createOrder';
import { TURNSTILE_ERROR } from '../orders/createOrder';
import { insertReview } from '../repos/reviews';
import { hashIp } from '../security/ipHash';
import { allowRequest } from '../security/rateLimit';

export type ReviewDeps = Omit<Deps, 'email'>;

export type SubmitReviewResult =
	| { status: 201; body: { ok: true } }
	| { status: 400; body: { errors: FieldErrors } }
	| { status: 429; body: { message: string } };

/** Reviews allowed per IP hash per day (spec §7). */
export const REVIEW_RATE_LIMIT = 3;
export const REVIEW_RATE_MESSAGE = 'Thank you! We have already received several reviews from your connection today. Please try again tomorrow.';
export const NEW_REVIEW_TELEGRAM = 'New review waiting for approval';

/**
 * Stores a customer's review as `pending` for the owner to approve. Turnstile
 * first, then the fields, then the daily limit, so a customer who fixes a
 * typo does not use up their allowance.
 */
export async function submitReview(input: unknown, deps: ReviewDeps): Promise<SubmitReviewResult> {
	const token = (input as { turnstileToken?: unknown } | null)?.turnstileToken;
	if (typeof token !== 'string' || !token || !(await deps.verify(token))) {
		return { status: 400, body: { errors: { turnstile: TURNSTILE_ERROR } } };
	}

	const parsed = reviewSchema.safeParse(input);
	if (!parsed.success) return { status: 400, body: { errors: zodToFieldErrors(parsed.error) } };

	const ipHash = await hashIp(deps.ip, deps.env.IP_HASH_SALT);
	if (!(await allowRequest(deps.db, 'review', ipHash, REVIEW_RATE_LIMIT, 86_400, deps.now))) {
		return { status: 429, body: { message: REVIEW_RATE_MESSAGE } };
	}

	const r = parsed.data;
	await insertReview(getDb({ DB: deps.db }), {
		authorName: r.authorName,
		context: r.context || null,
		body: r.body,
		source: 'website',
		consentToPublish: true,
		status: 'pending',
	});
	deps.waitUntil(deps.telegram(NEW_REVIEW_TELEGRAM).catch(() => undefined));
	return { status: 201, body: { ok: true } };
}
