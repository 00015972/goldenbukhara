import type { OrderWithLines } from '../repos/orders';
import { escapeHtml } from '../../lib/html';
import { ORDER_NOT_CONFIRMED_TEXT } from '../../lib/orderCopy';
import { fulfilmentLine, lineText, subtotalLine } from './orderText';

export { escapeHtml };

/** How long to wait for Resend before counting the email as failed. */
const SEND_TIMEOUT_MS = 10_000;

export type EmailMessage = { to: string; subject: string; text: string; html: string; replyTo?: string };

export interface EmailSender {
	send(m: EmailMessage): Promise<void>;
}

/** The env values the email senders use. */
export type EmailEnv = {
	EMAIL_PROVIDER: 'cloudflare' | 'resend' | 'fake';
	EMAIL_FROM: string;
	EMAIL_API_KEY?: string;
	SEND_EMAIL?: SendEmail;
};

const SENDER_NAME = 'Golden Bukhara';

/** Keeps messages in memory; used in tests and when EMAIL_PROVIDER is `fake`. */
/**
 * Records messages instead of sending them. With `log` on (EMAIL_PROVIDER=fake),
 * each message is also printed, so a local order can be checked in the dev log.
 * Never use the fake provider in production: nothing reaches the customer.
 */
export class FakeEmailSender implements EmailSender {
	sent: EmailMessage[] = [];

	constructor(private readonly log = false) {}

	async send(m: EmailMessage): Promise<void> {
		this.sent.push(m);
		if (this.log) console.log(`[fake email] to ${m.to}: ${m.subject}\n${m.text}`);
	}
}

class CloudflareEmailSender implements EmailSender {
	constructor(
		private binding: SendEmail,
		private from: string,
	) {}

	async send(m: EmailMessage): Promise<void> {
		await this.binding.send({
			from: { name: SENDER_NAME, email: this.from },
			to: m.to,
			subject: m.subject,
			text: m.text,
			html: m.html,
			...(m.replyTo ? { replyTo: m.replyTo } : {}),
		});
	}
}

class ResendEmailSender implements EmailSender {
	constructor(
		private apiKey: string,
		private from: string,
		private fetchImpl: typeof fetch,
	) {}

	async send(m: EmailMessage): Promise<void> {
		// Called as a plain function: the Workers runtime rejects `this.fetchImpl(...)` ("Illegal invocation").
		const { fetchImpl } = this;
		const response = await fetchImpl('https://api.resend.com/emails', {
			method: 'POST',
			headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
			body: JSON.stringify({
				from: `${SENDER_NAME} <${this.from}>`,
				to: [m.to],
				subject: m.subject,
				text: m.text,
				html: m.html,
				...(m.replyTo ? { reply_to: m.replyTo } : {}),
			}),
			signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
		});
		if (!response.ok) {
			const detail = await response.text().catch(() => '');
			throw new Error(`Resend failed (HTTP ${response.status}): ${detail.slice(0, 200)}`);
		}
	}
}

/** A sender that fails each send with a setup problem, so callers record it instead of failing the whole request. */
function misconfigured(problem: string): EmailSender {
	return {
		send: async () => {
			throw new Error(problem);
		},
	};
}

/**
 * The sender chosen by EMAIL_PROVIDER. A missing key or binding is reported
 * when an email is sent, never here, so an order is still saved and shows
 * the "alert not sent" badge rather than the customer seeing an error.
 */
export function createEmailSender(env: EmailEnv, fetchImpl: typeof fetch = fetch): EmailSender {
	switch (env.EMAIL_PROVIDER) {
		case 'cloudflare':
			if (!env.SEND_EMAIL) return misconfigured('EMAIL_PROVIDER is "cloudflare" but the SEND_EMAIL binding is missing');
			return new CloudflareEmailSender(env.SEND_EMAIL, env.EMAIL_FROM);
		case 'resend':
			if (!env.EMAIL_API_KEY) return misconfigured('EMAIL_PROVIDER is "resend" but EMAIL_API_KEY is not set');
			return new ResendEmailSender(env.EMAIL_API_KEY, env.EMAIL_FROM, fetchImpl);
		case 'fake':
			return new FakeEmailSender(true);
	}
}

function htmlParagraphs(paragraphs: string[]): string {
	return paragraphs.map((p) => `<p>${escapeHtml(p).replaceAll('\n', '<br>')}</p>`).join('\n');
}

function htmlDocument(body: string): string {
	return `<!DOCTYPE html><html><body style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#2E1C14">\n${body}\n</body></html>`;
}

export { ORDER_NOT_CONFIRMED_TEXT };

/** The customer's copy of their order request (spec §7). */
export function customerOrderEmail(order: OrderWithLines): { subject: string; text: string; html: string } {
	const summary = [...order.lines.map(lineText), subtotalLine(order)].join('\n');
	const details = [fulfilmentLine(order)];
	if (order.fulfilment === 'delivery' && order.deliveryAddress) details.push(`Address: ${order.deliveryAddress}`);
	if (order.specialRequests?.trim()) details.push(`Requests: ${order.specialRequests.trim()}`);

	const paragraphs = [
		`Hi ${order.customerName},`,
		`Thank you for your order request ${order.number}.`,
		summary,
		details.join('\n'),
		ORDER_NOT_CONFIRMED_TEXT,
		'Golden Bukhara',
	];
	return {
		subject: `We received your order request ${order.number}`,
		text: paragraphs.join('\n\n'),
		html: htmlDocument(htmlParagraphs(paragraphs)),
	};
}

/** The admin password reset email. The link is valid for 30 minutes (spec §5). */
export function passwordResetEmail(link: string): { subject: string; text: string; html: string } {
	const intro = 'Someone asked to reset the password for the Golden Bukhara admin panel.';
	const expiry = 'This link works once and expires in 30 minutes. If you did not ask for this, you can ignore this email.';
	return {
		subject: 'Reset your Golden Bukhara admin password',
		text: [intro, `Set a new password: ${link}`, expiry].join('\n\n'),
		html: htmlDocument(
			`<p>${escapeHtml(intro)}</p>\n<p><a href="${escapeHtml(link)}">Set a new password</a></p>\n<p>${escapeHtml(expiry)}</p>`,
		),
	};
}
