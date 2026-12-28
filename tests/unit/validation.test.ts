import { describe, expect, it } from 'vitest';
import { orderRequestSchema, reviewSchema, zodToFieldErrors, type FieldErrors } from '../../src/lib/validation';

const validDelivery = {
	clientRequestId: '6f1c2b8e-4d3a-4f6b-9c1e-2a7d5e8f0b13',
	lines: [
		{ kind: 'item', id: 3, quantity: 2 },
		{ kind: 'package', id: 1, size: 5, quantity: 1 },
	],
	customer: { name: 'Aziza Karimova', phone: '021 123 4567', email: 'aziza@example.com' },
	fulfilment: 'delivery',
	address: '12 Cuba Street, Te Aro, Wellington',
	date: '2027-01-10',
	time: '12:30',
	specialRequests: '',
	turnstileToken: 'token',
};

function errorsFor(input: unknown): FieldErrors {
	const result = orderRequestSchema.safeParse(input);
	if (result.success) return {};
	return zodToFieldErrors(result.error);
}

function withLine(line: Record<string, unknown>) {
	return { ...validDelivery, lines: [line] };
}

describe('orderRequestSchema', () => {
	it('accepts a valid delivery request', () => {
		expect(orderRequestSchema.safeParse(validDelivery).success).toBe(true);
	});

	it('trims spaces around the email, as phone keyboards and autofill add them', () => {
		const parsed = orderRequestSchema.safeParse({ ...validDelivery, customer: { ...validDelivery.customer, email: ' aziza@example.com ' } });
		expect(parsed.success && parsed.data.customer.email).toBe('aziza@example.com');
	});

	it('rejects an empty or too long name', () => {
		expect(errorsFor({ ...validDelivery, customer: { ...validDelivery.customer, name: '' } })).toHaveProperty(['customer.name']);
		expect(errorsFor({ ...validDelivery, customer: { ...validDelivery.customer, name: 'a'.repeat(81) } })).toHaveProperty([
			'customer.name',
		]);
	});

	it('rejects bad phone numbers', () => {
		for (const phone of ['abc', '123456', '1'.repeat(21)]) {
			expect(errorsFor({ ...validDelivery, customer: { ...validDelivery.customer, phone } })).toHaveProperty(['customer.phone']);
		}
	});

	it('accepts an international phone number', () => {
		const input = { ...validDelivery, customer: { ...validDelivery.customer, phone: '+64 21 123 4567' } };
		expect(orderRequestSchema.safeParse(input).success).toBe(true);
	});

	it('rejects a bad email', () => {
		expect(errorsFor({ ...validDelivery, customer: { ...validDelivery.customer, email: 'x@' } })).toHaveProperty(['customer.email']);
	});

	it('requires an address of at least 5 characters for delivery', () => {
		expect(errorsFor({ ...validDelivery, address: 'abc' })).toHaveProperty(['address']);
	});

	it('lets collection orders omit the address', () => {
		const { address: _address, ...rest } = validDelivery;
		expect(orderRequestSchema.safeParse({ ...rest, fulfilment: 'collection' }).success).toBe(true);
	});

	it('rejects special requests over 1,000 characters', () => {
		expect(errorsFor({ ...validDelivery, specialRequests: 'a'.repeat(1001) })).toHaveProperty(['specialRequests']);
	});

	it('rejects an empty order', () => {
		expect(errorsFor({ ...validDelivery, lines: [] })).toHaveProperty(['lines']);
	});

	it('rejects quantities that are not whole numbers from 1 to 99', () => {
		for (const quantity of [0, 100, 1.5]) {
			expect(errorsFor(withLine({ kind: 'item', id: 3, quantity }))).toHaveProperty(['lines.0.quantity']);
		}
	});

	it('rejects package sizes other than 3 or 5', () => {
		expect(errorsFor(withLine({ kind: 'package', id: 1, size: 4, quantity: 1 }))).toHaveProperty(['lines.0.size']);
	});

	it('requires a client request id', () => {
		const { clientRequestId: _id, ...rest } = validDelivery;
		expect(errorsFor(rest)).toHaveProperty(['clientRequestId']);
	});
});

describe('reviewSchema', () => {
	const validReview = { authorName: 'Dilnoza', context: 'Family party', body: 'The plov was wonderful.', consent: true, turnstileToken: 't' };

	it('accepts a valid review with or without context', () => {
		expect(reviewSchema.safeParse(validReview).success).toBe(true);
		const { context: _context, ...withoutContext } = validReview;
		expect(reviewSchema.safeParse(withoutContext).success).toBe(true);
	});

	it('rejects missing consent and over-long fields', () => {
		const bad = reviewSchema.safeParse({ ...validReview, consent: false, authorName: 'a'.repeat(61), context: 'c'.repeat(81), body: 'b'.repeat(601) });
		expect(bad.success).toBe(false);
		if (!bad.success) {
			expect(Object.keys(zodToFieldErrors(bad.error)).sort()).toEqual(['authorName', 'body', 'consent', 'context']);
		}
	});
});
