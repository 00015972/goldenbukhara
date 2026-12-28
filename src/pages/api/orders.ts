import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getDb } from '../../db/client';
import { jsonResponse, readJson } from '../../server/http';
import { createEmailSender } from '../../server/notify/email';
import { sendTelegram } from '../../server/notify/telegram';
import { createOrderRequest } from '../../server/orders/createOrder';
import { getSettings } from '../../server/repos/settings';
import { verifyTurnstile } from '../../server/security/turnstile';

export const prerender = false;

/** Generous for 50 lines and a 1,000-character request; anything bigger is not a real order. */
const MAX_BODY_BYTES = 32 * 1024;

export const POST: APIRoute = async ({ request, locals }) => {
	const body = await readJson(request, MAX_BODY_BYTES);
	if (!body.ok) return body.response;

	const settings = await getSettings(getDb(env));
	const ip = request.headers.get('CF-Connecting-IP') ?? '';
	const result = await createOrderRequest(body.value, {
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
	return jsonResponse(result.body, result.status);
};
