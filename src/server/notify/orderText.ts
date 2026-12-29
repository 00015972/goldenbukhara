import { formatNzd } from '../../lib/money';
import { describeFulfilment } from '../../lib/orderCopy';
import type { OrderLine, OrderWithLines } from '../repos/orders';

export { formatNzDay } from '../../lib/orderCopy';

/** `Collection · Sun 10 Jan 2027 at 12:30` (the time is left out when not given). */
export function fulfilmentLine(order: Pick<OrderWithLines, 'fulfilment' | 'preferredDate' | 'preferredTime'>): string {
	return describeFulfilment(order.fulfilment, order.preferredDate, order.preferredTime);
}

/** `2 × Beef Samsa (NZ$7) = NZ$14` */
export function lineText(line: Pick<OrderLine, 'quantity' | 'nameSnapshot' | 'unitPriceCents' | 'lineTotalCents'>): string {
	return `${line.quantity} × ${line.nameSnapshot} (${formatNzd(line.unitPriceCents)}) = ${formatNzd(line.lineTotalCents)}`;
}

export function subtotalLine(order: Pick<OrderWithLines, 'subtotalCents'>): string {
	return `Subtotal: ${formatNzd(order.subtotalCents)}`;
}
