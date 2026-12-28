import { getDb } from '../../db/client';
import { customerOrderEmail, escapeHtml, type EmailSender } from '../notify/email';
import { formatOrderTelegram } from '../notify/telegram';
import { getOrderById, markAlert } from '../repos/orders';
import type { Settings } from '../repos/settings';
import { getOwnerEmail } from '../repos/users';

export type AlertDeps = {
	db: D1Database;
	settings: Settings;
	env: Pick<Cloudflare.Env, 'SITE_URL'>;
	email: EmailSender;
	telegram: (text: string) => Promise<void>;
};

function message(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}

/**
 * Sends whatever has not been sent yet for an order: the owner's Telegram
 * alert (one retry, then an email to the owner if an address is set) and the
 * customer's email. Never throws; failures are recorded on the order.
 */
export async function sendOrderAlerts(orderId: number, deps: AlertDeps): Promise<void> {
	try {
		await sendMissingAlerts(orderId, deps);
	} catch (e) {
		// Nothing could be recorded (usually the database itself failed). The
		// order list still shows "Alert not sent" once the alerts are overdue.
		console.error(`Order alerts for order ${orderId} failed`, e);
	}
}

async function sendMissingAlerts(orderId: number, deps: AlertDeps): Promise<void> {
	const db = getDb({ DB: deps.db });
	const order = await getOrderById(db, orderId);
	if (!order) return;

	if (!order.telegramSentAt) {
		const text = formatOrderTelegram(order, deps.env.SITE_URL);
		let error: unknown = null;
		for (let attempt = 0; attempt < 2; attempt++) {
			try {
				await deps.telegram(text);
				error = null;
				break;
			} catch (e) {
				error = e;
			}
		}
		if (error === null) {
			await markAlert(db, order.id, 'telegram', true);
		} else {
			await markAlert(db, order.id, 'telegram', false, message(error));
			const owner = deps.settings.ownerNotificationEmail;
			if (owner) {
				try {
					await deps.email.send({
						to: owner,
						subject: `New order request ${order.number} (Telegram alert failed)`,
						text,
						html: `<pre style="font-family:Arial,Helvetica,sans-serif;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
					});
				} catch {
					// The order list still shows the "alert not sent" badge with a Resend button.
				}
			}
		}
	}

	if (!order.customerEmailSentAt) {
		try {
			const email = customerOrderEmail(order);
			const replyTo = deps.settings.ownerNotificationEmail ?? (await getOwnerEmail(db));
			await deps.email.send({ to: order.customerEmail, ...email, ...(replyTo ? { replyTo } : {}) });
			await markAlert(db, order.id, 'email', true);
		} catch (e) {
			await markAlert(db, order.id, 'email', false, message(e));
		}
	}
}

