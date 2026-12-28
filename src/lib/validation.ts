import { z, type ZodError } from 'zod';

/** Error messages keyed by field path, such as `customer.phone` or `lines.0.quantity`. */
export type FieldErrors = Record<string, string>;

const quantity = z
	.number({ error: 'Quantity must be a whole number from 1 to 99.' })
	.int({ error: 'Quantity must be a whole number from 1 to 99.' })
	.min(1, { error: 'Quantity must be a whole number from 1 to 99.' })
	.max(99, { error: 'Quantity must be a whole number from 1 to 99.' });

const refId = z.number().int().positive();

const itemLine = z.object({ kind: z.literal('item'), id: refId, quantity });
const packageLine = z.object({
	kind: z.literal('package'),
	id: refId,
	size: z.union([z.literal(3), z.literal(5)], { error: 'Please choose a package for 3 or 5 people.' }),
	quantity,
});

const isoDate = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Please choose a date.' })
	.refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), {
		error: 'Please choose a date.',
	});

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'Please choose a time.' });

/** NZ or international numbers: digits, spaces and an optional leading +, 7 to 20 characters. */
const phone = z
	.string()
	.trim()
	.regex(/^(?=.{7,20}$)\+?[0-9 ]+$/, { error: 'Please enter a phone number (7 to 20 digits, spaces or +).' });

export const orderRequestSchema = z
	.object({
		clientRequestId: z.uuid(),
		lines: z
			.array(z.discriminatedUnion('kind', [itemLine, packageLine]))
			.min(1, { error: 'Please add at least one dish or package to your order.' })
			.max(50),
		customer: z.object({
			name: z.string().trim().min(1, { error: 'Please enter your name.' }).max(80, { error: 'Your name can be up to 80 characters.' }),
			phone,
			email: z
				.string({ error: 'Please enter a valid email address.' })
				.trim()
				.pipe(z.email({ error: 'Please enter a valid email address.' }).max(254, { error: 'Please enter a valid email address.' })),
		}),
		fulfilment: z.enum(['collection', 'delivery'], { error: 'Please choose collection or delivery.' }),
		address: z.string().trim().max(200, { error: 'The address can be up to 200 characters.' }).optional(),
		date: isoDate,
		time: z.preprocess((v) => (v === '' ? null : v), hhmm.nullable().optional()),
		specialRequests: z.string().max(1000, { error: 'Special requests can be up to 1,000 characters.' }).optional().default(''),
		turnstileToken: z.string().min(1).max(2048),
	})
	.superRefine((order, ctx) => {
		if (order.fulfilment === 'delivery' && (order.address ?? '').length < 5) {
			ctx.addIssue({ code: 'custom', path: ['address'], message: 'Please enter a delivery address (5 to 200 characters).' });
		}
	});

export type OrderRequest = z.infer<typeof orderRequestSchema>;

export const reviewSchema = z.object({
	authorName: z.string().trim().min(1, { error: 'Please enter your name.' }).max(60, { error: 'Your name can be up to 60 characters.' }),
	context: z.string().trim().max(80, { error: 'This can be up to 80 characters.' }).optional(),
	body: z.string().trim().min(1, { error: 'Please write your review.' }).max(600, { error: 'Your review can be up to 600 characters.' }),
	consent: z.literal(true, { error: 'Please agree that we may show your review on our website.' }),
	turnstileToken: z.string().min(1).max(2048),
});

export type ReviewRequest = z.infer<typeof reviewSchema>;

/** The first message for each field, keyed by its path joined with `.`. */
export function zodToFieldErrors(e: ZodError): FieldErrors {
	const errors: FieldErrors = {};
	for (const issue of e.issues) {
		const key = issue.path.map(String).join('.') || '_form';
		errors[key] ??= issue.message;
	}
	return errors;
}
