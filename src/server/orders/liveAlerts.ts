import { createEmailSender, type EmailSender } from '../notify/email';
import { sendTelegram } from '../notify/telegram';
import type { Settings } from '../repos/settings';
import type { AlertDeps } from './alerts';

/** Sends a Telegram message to the chat set in Order rules. */
export function telegramSender(env: Pick<Cloudflare.Env, 'TELEGRAM_BOT_TOKEN'>, settings: Settings): (text: string) => Promise<void> {
	return async (text) => {
		if (!settings.telegramChatId) throw new Error('Telegram chat ID is not set in Order rules');
		await sendTelegram(env.TELEGRAM_BOT_TOKEN, settings.telegramChatId, text);
	};
}

/** The real Telegram and email senders for sendOrderAlerts. */
export function liveAlertDeps(env: Cloudflare.Env, settings: Settings, email: EmailSender = createEmailSender(env)): AlertDeps {
	return { db: env.DB, settings, env, email, telegram: telegramSender(env, settings) };
}
