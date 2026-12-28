import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getDb } from '../../db/client';
import { jsonResponse, readJson } from '../../server/http';
import { sendTelegram } from '../../server/notify/telegram';
import { getSettings } from '../../server/repos/settings';
import { submitReview } from '../../server/reviews/submitReview';
import { verifyTurnstile } from '../../server/security/turnstile';

export const prerender = false;

const MAX_BODY_BYTES = 8 * 1024;

export const POST: APIRoute = async ({ request, locals }) => {
	const body = await readJson(request, MAX_BODY_BYTES);
	if (!body.ok) return body.response;

	const settings = await getSettings(getDb(env));
	const ip = request.headers.get('CF-Connecting-IP') ?? '';
	const result = await submitReview(body.value, {
		db: env.DB,
		settings,
		now: new Date(),
		ip,
		env,
		verify: (token) => verifyTurnstile(token, env.TURNSTILE_SECRET, ip),
		waitUntil: (p) => locals.cfContext.waitUntil(p),
		telegram: async (text) => {
			if (!settings.telegramChatId) return;
			await sendTelegram(env.TELEGRAM_BOT_TOKEN, settings.telegramChatId, text);
		},
	});
	return jsonResponse(result.body, result.status);
};
