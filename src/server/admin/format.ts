import { NZ_TIME_ZONE } from '../../lib/time';

const stampFormat = new Intl.DateTimeFormat('en-NZ', {
	timeZone: NZ_TIME_ZONE,
	weekday: 'short',
	day: 'numeric',
	month: 'short',
	hour: 'numeric',
	minute: '2-digit',
});

/** A UTC timestamp as NZ local time, e.g. "Thu 7 Jan, 1:05 pm". */
export function nzStamp(iso: string): string {
	return stampFormat.format(new Date(iso));
}

/** `tel:` link target: digits and a leading + only. */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

/** How long the background alerts get before an order without them counts as "alert not sent". */
export const ALERT_GRACE_MS = 2 * 60_000;

type AlertState = { telegramSentAt: string | null; customerEmailSentAt: string | null; alertError: string | null; createdAt: string };

/**
 * Whether to show the "Alert not sent" badge: a recorded failure, or either
 * alert still missing after the grace period (the background task may have
 * died before it could record anything).
 */
export function alertNotSent(order: AlertState, now: Date = new Date()): boolean {
	if (order.alertError) return true;
	if (order.telegramSentAt && order.customerEmailSentAt) return false;
	return now.getTime() - new Date(order.createdAt).getTime() > ALERT_GRACE_MS;
}
