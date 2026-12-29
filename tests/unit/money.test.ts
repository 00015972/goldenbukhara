import { describe, expect, it } from 'vitest';
import { formatNzd } from '../../src/lib/money';

describe('formatNzd', () => {
	it('shows whole dollars without cents', () => {
		expect(formatNzd(1500)).toBe('NZ$15');
		expect(formatNzd(9500)).toBe('NZ$95');
		expect(formatNzd(0)).toBe('NZ$0');
	});

	it('shows two decimals when there are cents', () => {
		expect(formatNzd(1550)).toBe('NZ$15.50');
	});
});
