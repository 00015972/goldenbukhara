/** Formats integer cents as NZD: `$15` for whole dollars, `$15.50` otherwise. */
export function formatNzd(cents: number): string {
	const sign = cents < 0 ? '-' : '';
	const abs = Math.abs(Math.round(cents));
	const dollars = Math.floor(abs / 100);
	const rest = abs % 100;
	return rest === 0 ? `${sign}$${dollars}` : `${sign}$${dollars}.${String(rest).padStart(2, '0')}`;
}
