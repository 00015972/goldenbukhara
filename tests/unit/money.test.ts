import { describe, expect, it } from 'vitest';
import { formatNzd } from '../../src/lib/money';

describe('formatNzd', () => {
	it('shows whole dollars without cents', () => {
		expect(formatNzd(1500)).toBe('$15');
		expect(formatNzd(9500)).toBe('$95');
		expect(formatNzd(0)).toBe('$0');
	});

	it('shows two decimals when there are cents', () => {
		expect(formatNzd(1550)).toBe('$15.50');
	});
});
