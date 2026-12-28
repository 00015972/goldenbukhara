import { z } from 'zod';
import type { Db } from '../../db/client';
import { updateSettings, type Settings } from '../repos/settings';
import type { FieldErrors, FormValues } from './catalogForms';

export const SAVED = 'Saved.';
export const TEST_TELEGRAM_TEXT = 'Golden Bukhara: this is a test message from the admin panel. New order alerts will arrive in this chat.';
export const NOTICE_HOURS_MAX = 720;
export const CONDITIONS_MAX = 20;

export type RulesResult = { kind: 'saved' } | { kind: 'invalid'; errors: FieldErrors; values: FormValues };

/** One condition per line; blank lines and surrounding spaces are dropped. */
export function parseConditions(raw: string): string[] {
	return raw
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
}

/** Sends the "Send test message" text and reports the result in words for the owner. */
export async function sendTestTelegram(chatId: string | null, send: (text: string) => Promise<void>): Promise<{ ok: boolean; message: string }> {
	if (!chatId) return { ok: false, message: 'Please save a Telegram chat ID first.' };
	try {
		await send(TEST_TELEGRAM_TEXT);
		return { ok: true, message: 'Test message sent.' };
	} catch (e) {
		return { ok: false, message: e instanceof Error ? e.message : String(e) };
	}
}

const field = (form: FormData, key: string) => {
	const v = form.get(key);
	return typeof v === 'string' ? v.trim() : '';
};

function values(form: FormData): FormValues {
	const out: FormValues = {};
	for (const [k, v] of form) if (typeof v === 'string' && k !== '_csrf') out[k] = v;
	return out;
}

/** Validates the Order rules form and saves every setting at once, or none. */
export async function saveRulesForm(db: Db, form: FormData): Promise<RulesResult> {
	const errors: FieldErrors = {};
	const patch: Partial<Settings> = {};

	const min = field(form, 'min_order');
	if (/^\d{1,4}(\.\d{1,2})?$/.test(min)) patch.minOrderCents = Math.round(parseFloat(min) * 100);
	else errors.min_order = 'Enter an amount in dollars, like 50 (or 0 for no minimum).';

	const notice = field(form, 'notice_hours');
	if (/^\d{1,3}$/.test(notice) && Number(notice) <= NOTICE_HOURS_MAX) patch.noticeHours = Number(notice);
	else errors.notice_hours = `Enter a whole number of hours from 0 to ${NOTICE_HOURS_MAX}.`;

	const text = (key: string, label: string, max: number, required: boolean) => {
		const value = field(form, key);
		if (required && !value) errors[key] = `Please enter ${label}.`;
		else if (value.length > max) errors[key] = `Please keep ${label} to ${max} characters.`;
		return value;
	};
	patch.ordersPausedMessage = text('orders_paused_message', 'the paused message', 300, true);
	patch.collectionText = text('collection_text', 'the collection text', 400, true);
	patch.deliveryText = text('delivery_text', 'the delivery text', 600, true);

	const conditions = parseConditions(String(form.get('order_conditions') ?? ''));
	if (conditions.length > CONDITIONS_MAX) errors.order_conditions = `Please keep to ${CONDITIONS_MAX} conditions.`;
	else if (conditions.some((c) => c.length > 300)) errors.order_conditions = 'Please keep each condition to 300 characters.';
	patch.orderConditions = conditions;

	const chatId = field(form, 'telegram_chat_id');
	if (chatId && !/^-?\d{1,20}$/.test(chatId) && !/^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(chatId)) {
		errors.telegram_chat_id = 'A chat ID is a number such as -1001234567890 (or @channelname).';
	}
	patch.telegramChatId = chatId || null;

	const email = field(form, 'owner_notification_email').toLowerCase();
	if (email && !z.email().max(254).safeParse(email).success) errors.owner_notification_email = 'Please enter a valid email address, or leave it empty.';
	patch.ownerNotificationEmail = email || null;

	patch.minOrderExemptWithPackage = form.get('min_order_exempt_with_package') === 'on';
	patch.ordersPaused = form.get('orders_paused') === 'on';

	if (Object.keys(errors).length > 0) return { kind: 'invalid', errors, values: values(form) };
	await updateSettings(db, patch);
	return { kind: 'saved' };
}

