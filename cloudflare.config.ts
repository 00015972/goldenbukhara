import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from '@astrojs/cloudflare/entrypoints/server' with { type: 'cf-worker' };

// Local D1 commands (`cf d1 ... --local`) need a database ID. Until the production
// database exists, every non-production mode uses this fixed local-only ID, so
// `astro dev` and the npm db:* scripts share one local database.
export const LOCAL_DB_ID = '00000000-0000-4000-8000-00000000db01';

type EmailProvider = 'cloudflare' | 'resend' | 'fake';
/** Cloudflare's public Turnstile test site key: always passes. Never deployed (scripts/check-deploy-env.ts). */
export const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';

export default defineConfig(({ mode }) => {
	// Production values come from the deploy environment (README, "Deploy"); every other mode uses local defaults.
	const production = mode === 'production';
	const fromDeploy = (name: string, fallback: string) => (production ? process.env[name] || fallback : fallback);
	const emailProvider = fromDeploy('EMAIL_PROVIDER', production ? 'resend' : 'fake') as EmailProvider;
	return {
		worker: {
			name: 'goldenbukhara',
			compatibilityDate: '2026-12-17',
			compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
			entrypoint,
			// The live site's address. Deploying with a custom domain also turns the *.workers.dev address off.
			domains: production ? ['goldenbukhara.nz'] : [],
			env: {
				ASSETS: bindings.assets(),
				DB: bindings.d1(mode === 'production' ? { name: 'goldenbukhara-db' } : { name: 'goldenbukhara-db', id: LOCAL_DB_ID }),
				MEDIA: bindings.r2({ name: 'goldenbukhara-media' }),
				SITE_URL: bindings.text<string>(fromDeploy('SITE_URL', production ? 'https://goldenbukhara.nz' : 'http://localhost:4321')),
				EMAIL_PROVIDER: bindings.text<EmailProvider>(emailProvider),
				EMAIL_FROM: bindings.text<string>(
					fromDeploy('EMAIL_FROM', production ? 'orders@goldenbukhara.nz' : 'orders@goldenbukhara.invalid'),
				),
				TURNSTILE_SITE_KEY: bindings.text<string>(fromDeploy('TURNSTILE_SITE_KEY', TURNSTILE_TEST_SITE_KEY)),
				// Cloudflare Email Service, only when it is the chosen sender.
				...(emailProvider === 'cloudflare' ? { SEND_EMAIL: bindings.sendEmail({}) } : {}),
				TURNSTILE_SECRET: bindings.secret(),
				TELEGRAM_BOT_TOKEN: bindings.secret(),
				EMAIL_API_KEY: bindings.secret(),
				IP_HASH_SALT: bindings.secret(),
				SESSION_SECRET: bindings.secret(),
			},
			observability: { enabled: true },
		},
	};
});
