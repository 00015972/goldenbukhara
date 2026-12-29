/** Formats integer cents as NZD: `NZ$15` for whole dollars, `NZ$15.50` otherwise. A plain `$` reads as US dollars to some customers. */
export function formatNzd(cents: number): string {
	const sign = cents < 0 ? '-' : '';
	const abs = Math.abs(Math.round(cents));
	const dollars = Math.floor(abs / 100);
	const rest = abs % 100;
	return rest === 0 ? `${sign}NZ$${dollars}` : `${sign}NZ$${dollars}.${String(rest).padStart(2, '0')}`;
}
