import type { Db } from '../../db/client';
import { deleteReview, insertReview, listReviews, setReviewStatus, updateReview, type Review, type ReviewStatus } from '../repos/reviews';
import type { FieldErrors, FormValues } from './catalogForms';

export const REVIEW_TABS: { status: ReviewStatus; label: string }[] = [
	{ status: 'pending', label: 'Pending' },
	{ status: 'approved', label: 'Approved' },
	{ status: 'hidden', label: 'Hidden' },
];
export const OWNER_CONSENT_LABEL = 'The customer agreed to publish this review';

export type ReviewActionResult =
	| { kind: 'saved' }
	| { kind: 'confirm-delete'; review: Review }
	| { kind: 'invalid'; id: number; errors: FieldErrors; values: FormValues }
	| { kind: 'none' };

const field = (form: FormData, key: string) => {
	const v = form.get(key);
	return typeof v === 'string' ? v.trim() : '';
};

/** Name, dish or event, and text, with the same limits as the public review form (spec §6). */
export function reviewFields(form: FormData): { errors: FieldErrors; authorName: string; context: string | null; body: string } {
	const errors: FieldErrors = {};
	const authorName = field(form, 'author_name');
	const context = field(form, 'context');
	const body = field(form, 'body');
	if (!authorName) errors.author_name = 'Please enter the customer’s name.';
	else if (authorName.length > 80) errors.author_name = 'Please keep the name to 80 characters.';
	if (context.length > 80) errors.context = 'Please keep the dish or event to 80 characters.';
	if (!body) errors.body = 'Please enter the review.';
	else if (body.length > 600) errors.body = 'Please keep the review to 600 characters.';
	return { errors, authorName, context: context || null, body };
}

function values(form: FormData): FormValues {
	const out: FormValues = {};
	for (const [k, v] of form) if (typeof v === 'string' && k !== '_csrf') out[k] = v;
	return out;
}

export async function applyReviewAction(db: Db, form: FormData): Promise<ReviewActionResult> {
	const id = Number(field(form, 'id'));
	const review = Number.isInteger(id) ? (await listReviews(db)).find((r) => r.id === id) : undefined;
	if (!review) return { kind: 'none' };
	switch (field(form, '_action')) {
		case 'approve':
			await setReviewStatus(db, id, 'approved');
			return { kind: 'saved' };
		case 'hide':
			await setReviewStatus(db, id, 'hidden');
			return { kind: 'saved' };
		case 'edit': {
			const { errors, ...patch } = reviewFields(form);
			if (Object.keys(errors).length > 0) return { kind: 'invalid', id, errors, values: values(form) };
			await updateReview(db, id, patch);
			return { kind: 'saved' };
		}
		case 'delete':
			if (field(form, 'confirm') !== 'yes') return { kind: 'confirm-delete', review };
			await deleteReview(db, id);
			return { kind: 'saved' };
		default:
			return { kind: 'none' };
	}
}

/** "Add review" for a review collected in person: needs the consent box, and is published at once. */
export async function addOwnerReview(db: Db, form: FormData): Promise<{ kind: 'saved' } | { kind: 'invalid'; errors: FieldErrors; values: FormValues }> {
	const { errors, ...fields } = reviewFields(form);
	if (form.get('consent') !== 'on') errors.consent = 'Please confirm that the customer agreed to publication.';
	if (Object.keys(errors).length > 0) return { kind: 'invalid', errors, values: values(form) };
	await insertReview(db, { ...fields, source: 'owner', consentToPublish: true, status: 'approved' });
	return { kind: 'saved' };
}
