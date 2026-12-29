import { describe, expect, it } from 'vitest';
import { checkMinimum, checkNotice, earliestOrderDate, nextStatuses, type RuleSettings } from '../../src/lib/rules';
import { nzDateOf, nzLocalToUtc } from '../../src/lib/time';

const MINIMUM_ERROR = 'Orders of separate dishes need to be at least NZ$50. Add more, or choose a family package.';
const settings: RuleSettings = { minOrderCents: 5000, minOrderExemptWithPackage: true, noticeHours: 48 };

describe('checkMinimum', () => {
	it('rejects separate dishes under the minimum with the exact copy', () => {
		expect(checkMinimum(4999, false, settings)).toBe(MINIMUM_ERROR);
	});

	it('accepts an order at the minimum', () => {
		expect(checkMinimum(5000, false, settings)).toBeNull();
	});

	it('exempts orders that contain a family package', () => {
		expect(checkMinimum(4200, true, settings)).toBeNull();
	});

	it('applies the minimum to packages when the exemption is off', () => {
		expect(checkMinimum(4200, true, { ...settings, minOrderExemptWithPackage: false })).toBe(MINIMUM_ERROR);
	});

	it('builds the amount from minOrderCents', () => {
		expect(checkMinimum(100, false, { ...settings, minOrderCents: 7550 })).toBe(
			'Orders of separate dishes need to be at least NZ$75.50. Add more, or choose a family package.',
		);
	});
});

describe('checkNotice', () => {
	const now = new Date('2027-01-08T00:00:00Z'); // 13:00 on 8 Jan in NZ (NZDT)

	it('rejects a time less than 48 hours ahead', () => {
		expect(checkNotice('2027-01-10', '12:00', now, 48)).toBe('Please order at least 48 hours ahead. The earliest is Sun 10 Jan, 1:00 pm.');
	});

	it('accepts exactly 48 hours ahead', () => {
		expect(checkNotice('2027-01-10', '13:00', now, 48)).toBeNull();
	});

	it('treats a missing time as 12:00', () => {
		expect(checkNotice('2027-01-10', null, now, 48)).toBe('Please order at least 48 hours ahead. The earliest is Sun 10 Jan, 1:00 pm.');
	});

	it('counts real hours across the April DST change', () => {
		const beforeDstEnd = new Date('2027-04-02T23:00:00Z'); // 12:00 on 3 Apr, NZDT
		expect(checkNotice('2027-04-05', '11:00', beforeDstEnd, 48)).toBeNull();
		expect(checkNotice('2027-04-05', '10:00', beforeDstEnd, 48)).toBe('Please order at least 48 hours ahead. The earliest is Mon 5 Apr, 11:00 am.');
	});

	it('rounds the earliest time up to the next 15 minutes', () => {
		expect(checkNotice('2027-01-10', '12:00', new Date('2027-01-08T00:07:30Z'), 48)).toBe('Please order at least 48 hours ahead. The earliest is Sun 10 Jan, 1:15 pm.');
	});

	it('uses noticeHours in the error text', () => {
		expect(checkNotice('2027-01-08', '14:00', now, 24)).toBe('Please order at least 24 hours ahead. The earliest is Sat 9 Jan, 1:00 pm.');
	});
});

describe('earliestOrderDate', () => {
	it('uses the NZ date, not the UTC date', () => {
		// 11:30 UTC on 9 Jan is 00:30 on 10 Jan in NZ.
		expect(earliestOrderDate(new Date('2027-01-09T11:30:00Z'), 48)).toBe('2027-01-12');
	});
});

describe('NZ time helpers', () => {
	it('converts NZ summer and winter wall times to UTC', () => {
		expect(nzLocalToUtc('2027-01-10', '13:00').toISOString()).toBe('2027-01-10T00:00:00.000Z');
		expect(nzLocalToUtc('2027-07-01', '09:30').toISOString()).toBe('2027-06-30T21:30:00.000Z');
	});

	it('gives the NZ calendar date of an instant', () => {
		expect(nzDateOf(new Date('2027-01-09T11:30:00Z'))).toBe('2027-01-10');
		expect(nzDateOf(new Date('2027-01-09T10:59:00Z'))).toBe('2027-01-09');
	});
});

describe('nextStatuses', () => {
	it('allows only forward moves or cancelling', () => {
		expect(nextStatuses('new')).toEqual(['confirmed', 'cancelled']);
		expect(nextStatuses('confirmed')).toEqual(['paid', 'cancelled']);
		expect(nextStatuses('paid')).toEqual(['completed', 'cancelled']);
		expect(nextStatuses('completed')).toEqual([]);
		expect(nextStatuses('cancelled')).toEqual([]);
	});
});
