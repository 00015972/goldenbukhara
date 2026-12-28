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
