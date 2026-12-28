import { NZ_TIME_ZONE, nzLocalToUtc } from './time';

/** Customer-facing order texts shared by the order page, the API and the emails (spec §7). */
export const ORDER_NOT_CONFIRMED_INTRO =
	'Your order is not confirmed yet. We will check availability, quantities and delivery, then contact you to confirm the final price and send payment instructions.';
export const ORDER_COOK_AFTER_PAYMENT = 'We start preparing your food once your order is confirmed and paid.';
export const ORDER_NOT_CONFIRMED_TEXT = `${ORDER_NOT_CONFIRMED_INTRO} ${ORDER_COOK_AFTER_PAYMENT}`;

export const TURNSTILE_ERROR = 'Please complete the security check and try again.';

const dayFormat = new Intl.DateTimeFormat('en-NZ', {
	timeZone: NZ_TIME_ZONE,
	weekday: 'short',
	day: 'numeric',
	month: 'short',
	year: 'numeric',
});

/** An NZ date such as `2027-01-10` as `Sun 10 Jan 2027`. */
export function formatNzDay(date: string): string {
	const parts = Object.fromEntries(dayFormat.formatToParts(nzLocalToUtc(date, '12:00')).map((p) => [p.type, p.value]));
	return `${parts.weekday} ${parts.day} ${parts.month} ${parts.year}`;
}

/** `Collection · Sun 10 Jan 2027 at 12:30` (the time is left out when not given). */
export function describeFulfilment(fulfilment: 'collection' | 'delivery', date: string, time: string | null): string {
	const how = fulfilment === 'delivery' ? 'Delivery' : 'Collection';
	return `${how} · ${formatNzDay(date)}${time ? ` at ${time}` : ''}`;
}

/** Shown by the order form and in the footer (spec §9). */
export const PRIVACY_NOTE = 'We use your details only to handle your order.';
