import type { OrderWithLines } from '../repos/orders';
import { fulfilmentLine, lineText, subtotalLine } from './orderText';

/** Telegram rejects message texts longer than this. */
export const TELEGRAM_MAX_LENGTH = 4096;
/** Special requests longer than this are cut in the alert; the full text is in the admin panel. */
const REQUESTS_PREVIEW_LENGTH = 500;
const SEE_ADMIN = '… (see admin)';

function truncate(text: string, max: number): string {
	if (text.length <= max) return text;
	return text.slice(0, Math.max(0, max - SEE_ADMIN.length)).trimEnd() + SEE_ADMIN;
}

/** The owner's new-order alert, as plain text in the spec §7 layout. */
export function formatOrderTelegram(order: OrderWithLines, siteUrl: string): string {
	const open = `Open: ${siteUrl.replace(/\/+$/, '')}/admin/orders/${order.number}`;
	const head = [
		`New order request ${order.number}`,
		fulfilmentLine(order),
		'',
		...order.lines.map(lineText),
		subtotalLine(order),
		'',
		`Name: ${order.customerName}   Phone: ${order.customerPhone}   Email: ${order.customerEmail}`,
	];
	if (order.fulfilment === 'delivery' && order.deliveryAddress) head.push(`Address: ${order.deliveryAddress}`);

	const requests = order.specialRequests?.trim();
	if (requests) {
		// Whatever room is left under Telegram's limit, and never more than the preview length.
		const fixed = [...head, '', open].join('\n').length + 1;
		const room = Math.min(REQUESTS_PREVIEW_LENGTH, TELEGRAM_MAX_LENGTH - fixed - 'Requests: '.length);
		head.push(`Requests: ${truncate(requests, room)}`);
	}

	return truncate([...head, '', open].join('\n'), TELEGRAM_MAX_LENGTH);
}

/** How long to wait for Telegram before counting the alert as failed. */
export const SEND_TIMEOUT_MS = 10_000;

/** Sends a plain-text message. Throws when Telegram does not answer `ok: true`. */
export async function sendTelegram(token: string, chatId: string, text: string, fetchImpl: typeof fetch = fetch): Promise<void> {
	const response = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ chat_id: chatId, text }),
		signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
	});
	const body = (await response.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
	if (!response.ok || body?.ok !== true) {
		throw new Error(`Telegram sendMessage failed (HTTP ${response.status}): ${body?.description ?? 'no description'}`);
	}
}
