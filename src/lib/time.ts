/** Every business date and time rule uses New Zealand time. */
export const NZ_TIME_ZONE = 'Pacific/Auckland';

const HOUR_MS = 3_600_000;

const nzParts = new Intl.DateTimeFormat('en-NZ', {
	timeZone: NZ_TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
	hourCycle: 'h23',
});

type WallClock = { year: number; month: number; day: number; hour: number; minute: number; second: number };

function wallClock(instant: Date): WallClock {
	const parts = Object.fromEntries(nzParts.formatToParts(instant).map((p) => [p.type, p.value]));
	return {
		year: Number(parts.year),
		month: Number(parts.month),
		day: Number(parts.day),
		hour: Number(parts.hour),
		minute: Number(parts.minute),
		second: Number(parts.second),
	};
}

/** How far NZ wall-clock time is ahead of UTC at `instant`, in milliseconds. */
function nzOffsetMs(instant: Date): number {
	const w = wallClock(instant);
	const wallAsUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
	const wholeSeconds = Math.floor(instant.getTime() / 1000) * 1000;
	return wallAsUtc - wholeSeconds;
}

/** The UTC instant of an NZ wall-clock date (`YYYY-MM-DD`) and time (`HH:MM`). */
export function nzLocalToUtc(date: string, time: string): Date {
	const [year, month, day] = date.split('-').map(Number);
	const [hour, minute] = time.split(':').map(Number);
	const guess = Date.UTC(year, month - 1, day, hour, minute);
	// Measure the offset at the guess, then correct once with the offset at the first answer.
	const first = guess - nzOffsetMs(new Date(guess));
	return new Date(guess - nzOffsetMs(new Date(first)));
}

/** The NZ calendar date (`YYYY-MM-DD`) of an instant. */
export function nzDateOf(instant: Date): string {
	const w = wallClock(instant);
	return `${w.year}-${String(w.month).padStart(2, '0')}-${String(w.day).padStart(2, '0')}`;
}

export function addHours(instant: Date, hours: number): Date {
	return new Date(instant.getTime() + hours * HOUR_MS);
}
