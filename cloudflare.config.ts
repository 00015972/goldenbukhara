import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from '@astrojs/cloudflare/entrypoints/server' with { type: 'cf-worker' };

// Local D1 commands (`cf d1 ... --local`) need a database ID. Until the production
// database exists, every non-production mode uses this fixed local-only ID, so
// `astro dev` and the npm db:* scripts share one local database.
export const LOCAL_DB_ID = '00000000-0000-4000-8000-00000000db01';

export default defineConfig(({ mode }) => ({
	worker: {
		name: 'goldenbukhara',
		compatibilityDate: '2026-12-17',
		compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
		entrypoint,
		env: {
			ASSETS: bindings.assets(),
			DB: bindings.d1(
				mode === 'production' ? { name: 'goldenbukhara-db' } : { name: 'goldenbukhara-db', id: LOCAL_DB_ID },
			),
			MEDIA: bindings.r2({ name: 'goldenbukhara-media' }),
			// Local and test defaults. Production values are set at deploy (README, "Deploy").
			SITE_URL: bindings.text<string>('http://localhost:4321'),
			EMAIL_PROVIDER: bindings.text<'cloudflare' | 'resend' | 'fake'>('fake'),
			EMAIL_FROM: bindings.text<string>('orders@goldenbukhara.invalid'),
			// Cloudflare's public Turnstile test key: always passes.
			TURNSTILE_SITE_KEY: bindings.text<string>('1x00000000000000000000AA'),
			TURNSTILE_SECRET: bindings.secret(),
			TELEGRAM_BOT_TOKEN: bindings.secret(),
			EMAIL_API_KEY: bindings.secret(),
			IP_HASH_SALT: bindings.secret(),
			SESSION_SECRET: bindings.secret(),
		},
		observability: { enabled: true },
	},
}));
