import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getDb } from '../../db/client';
import { createEmailSender } from '../../server/notify/email';
import { sendTelegram } from '../../server/notify/telegram';
import { createOrderRequest } from '../../server/orders/createOrder';
import { getSettings } from '../../server/repos/settings';
import { verifyTurnstile } from '../../server/security/turnstile';

export const prerender = false;

/** Generous for 50 lines and a 1,000-character request; anything bigger is not a real order. */
const MAX_BODY_BYTES = 32 * 1024;
const BAD_REQUEST = 'Something went wrong with your request. Please refresh the page and try again.';

export const POST: APIRoute = async ({ request, locals }) => {
	const raw = await request.text();
	if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
		return Response.json({ errors: { _form: BAD_REQUEST } }, { status: 413 });
	}
	let input: unknown;
	try {
		input = JSON.parse(raw);
	} catch {
		return Response.json({ errors: { _form: BAD_REQUEST } }, { status: 400 });
	}

	const settings = await getSettings(getDb(env));
	const ip = request.headers.get('CF-Connecting-IP') ?? '';
	const result = await createOrderRequest(input, {
		db: env.DB,
		settings,
		now: new Date(),
		ip,
		env,
		verify: (token) => verifyTurnstile(token, env.TURNSTILE_SECRET, ip),
		waitUntil: (p) => locals.cfContext.waitUntil(p),
		email: createEmailSender(env),
		telegram: async (text) => {
			if (!settings.telegramChatId) throw new Error('Telegram chat ID is not set in Order rules');
			await sendTelegram(env.TELEGRAM_BOT_TOKEN, settings.telegramChatId, text);
		},
	});
	return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
};
