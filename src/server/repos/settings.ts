import { sql } from 'drizzle-orm';
import { nowIso, type Db } from '../../db/client';
import { settings } from '../../db/schema';

export type Settings = {
	minOrderCents: number;
	minOrderExemptWithPackage: boolean;
	noticeHours: number;
	ordersPaused: boolean;
	ordersPausedMessage: string;
	collectionText: string;
	deliveryText: string;
	telegramChatId: string | null;
	ownerNotificationEmail: string | null;
	orderConditions: string[];
};

type Codec<T> = { key: string; read: (raw: string | null) => T; write: (value: T) => string | null };

const int = (key: string, fallback: number): Codec<number> => ({
	key,
	read: (raw) => (raw !== null && Number.isFinite(Number(raw)) ? Math.trunc(Number(raw)) : fallback),
	write: (v) => String(Math.trunc(v)),
});
const flag = (key: string, fallback: boolean): Codec<boolean> => ({
	key,
	read: (raw) => (raw === null ? fallback : raw === '1'),
	write: (v) => (v ? '1' : '0'),
});
const str = (key: string, fallback: string): Codec<string> => ({ key, read: (raw) => raw ?? fallback, write: (v) => v });
const optional = (key: string): Codec<string | null> => ({ key, read: (raw) => (raw === '' ? null : raw), write: (v) => v || null });
const list = (key: string): Codec<string[]> => ({
	key,
	read: (raw) => {
		try {
			const parsed: unknown = JSON.parse(raw ?? '[]');
			return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
		} catch {
			return [];
		}
	},
	write: (v) => JSON.stringify(v),
});

/** Maps each setting to its row key (spec §5) and how its text value is read and written. */
const CODECS: { [K in keyof Settings]: Codec<Settings[K]> } = {
	minOrderCents: int('min_order_cents', 5000),
	minOrderExemptWithPackage: flag('min_order_exempt_with_package', true),
	noticeHours: int('notice_hours', 48),
	ordersPaused: flag('orders_paused', false),
	ordersPausedMessage: str('orders_paused_message', 'We are not taking online orders at the moment.'),
	collectionText: str('collection_text', ''),
	deliveryText: str('delivery_text', ''),
	telegramChatId: optional('telegram_chat_id'),
	ownerNotificationEmail: optional('owner_notification_email'),
	orderConditions: list('order_conditions'),
};

export async function getSettings(db: Db): Promise<Settings> {
	const rows = await db.select({ key: settings.key, value: settings.value }).from(settings);
	const raw = new Map(rows.map((r) => [r.key, r.value]));
	const read = <K extends keyof Settings>(k: K): Settings[K] => CODECS[k].read(raw.get(CODECS[k].key) ?? null);
	return {
		minOrderCents: read('minOrderCents'),
		minOrderExemptWithPackage: read('minOrderExemptWithPackage'),
		noticeHours: read('noticeHours'),
		ordersPaused: read('ordersPaused'),
		ordersPausedMessage: read('ordersPausedMessage'),
		collectionText: read('collectionText'),
		deliveryText: read('deliveryText'),
		telegramChatId: read('telegramChatId'),
		ownerNotificationEmail: read('ownerNotificationEmail'),
		orderConditions: read('orderConditions'),
	};
}

export async function updateSettings(db: Db, patch: Partial<Settings>): Promise<void> {
	const updatedAt = nowIso();
	const statements = (Object.keys(patch) as (keyof Settings)[]).map((name) => {
		const codec = CODECS[name] as Codec<unknown>;
		const value = codec.write(patch[name]);
		return db
			.insert(settings)
			.values({ key: codec.key, value, updatedAt })
			.onConflictDoUpdate({ target: settings.key, set: { value: sql`excluded.value`, updatedAt } });
	});
	if (statements.length === 0) return;
	const [first, ...rest] = statements;
	await db.batch([first, ...rest]);
}
