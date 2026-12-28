import { formatNzd } from './money';
import { addHours, nzDateOf, nzLocalToUtc } from './time';

export type RuleSettings = {
	minOrderCents: number;
	minOrderExemptWithPackage: boolean;
	noticeHours: number;
};

/** Time assumed for the notice rule when the customer gives no time. */
export const DEFAULT_ORDER_TIME = '12:00';

/** The minimum-order error, or null when the order is allowed (spec §7). */
export function checkMinimum(subtotalCents: number, containsPackage: boolean, s: RuleSettings): string | null {
	if (containsPackage && s.minOrderExemptWithPackage) return null;
	if (subtotalCents >= s.minOrderCents) return null;
	return `Orders of separate dishes need to be at least ${formatNzd(s.minOrderCents)}. Add more, or choose a family package.`;
}

/** The notice error, or null when the NZ date and time are at least `noticeHours` real hours away. */
export function checkNotice(date: string, time: string | null, now: Date, noticeHours: number): string | null {
	const wanted = nzLocalToUtc(date, time ?? DEFAULT_ORDER_TIME);
	if (wanted.getTime() >= addHours(now, noticeHours).getTime()) return null;
	return `Please order at least ${noticeHours} hours ahead.`;
}

/** The first NZ date the date picker offers. */
export function earliestOrderDate(now: Date, noticeHours: number): string {
	return nzDateOf(addHours(now, noticeHours));
}

export type OrderStatus = 'new' | 'confirmed' | 'paid' | 'completed' | 'cancelled';

const NEXT: Record<OrderStatus, OrderStatus[]> = {
	new: ['confirmed', 'cancelled'],
	confirmed: ['paid', 'cancelled'],
	paid: ['completed', 'cancelled'],
	completed: [],
	cancelled: [],
};

/** The statuses an order may move to from `s`. */
/** How each status is shown in the admin panel. */
export const STATUS_LABEL: Record<OrderStatus, string> = {
	new: 'New',
	confirmed: 'Confirmed',
	paid: 'Paid',
	completed: 'Completed',
	cancelled: 'Cancelled',
};

export const ORDER_STATUSES = Object.keys(STATUS_LABEL) as OrderStatus[];

export function nextStatuses(s: OrderStatus): OrderStatus[] {
	return [...NEXT[s]];
}
