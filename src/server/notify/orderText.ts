import { formatNzd } from '../../lib/money';
import { NZ_TIME_ZONE, nzLocalToUtc } from '../../lib/time';
import type { OrderLine, OrderWithLines } from '../repos/orders';

const dayFormat = new Intl.DateTimeFormat('en-NZ', {
	timeZone: NZ_TIME_ZONE,
	weekday: 'short',
	day: 'numeric',
	month: 'short',
	year: 'numeric',
});

/** An NZ date such as `2027-01-10` as `Sat 10 Jan 2027`. */
export function formatNzDay(date: string): string {
	const parts = Object.fromEntries(dayFormat.formatToParts(nzLocalToUtc(date, '12:00')).map((p) => [p.type, p.value]));
	return `${parts.weekday} ${parts.day} ${parts.month} ${parts.year}`;
}

/** `Collection · Sat 10 Jan 2027 at 12:30` (the time is left out when not given). */
export function fulfilmentLine(order: Pick<OrderWithLines, 'fulfilment' | 'preferredDate' | 'preferredTime'>): string {
	const how = order.fulfilment === 'delivery' ? 'Delivery' : 'Collection';
	const when = formatNzDay(order.preferredDate) + (order.preferredTime ? ` at ${order.preferredTime}` : '');
	return `${how} · ${when}`;
}

/** `2 × Beef Samsa ($7) = $14` */
export function lineText(line: Pick<OrderLine, 'quantity' | 'nameSnapshot' | 'unitPriceCents' | 'lineTotalCents'>): string {
	return `${line.quantity} × ${line.nameSnapshot} (${formatNzd(line.unitPriceCents)}) = ${formatNzd(line.lineTotalCents)}`;
}

export function subtotalLine(order: Pick<OrderWithLines, 'subtotalCents'>): string {
	return `Subtotal: ${formatNzd(order.subtotalCents)}`;
}
