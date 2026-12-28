/// <reference types="vitest/config" />
import path from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import preact from '@astrojs/preact';
import { getViteConfig } from 'astro/config';

// getViteConfig adds Astro's Vite plugins, so tests can render .astro files with the container API.
// It loads no astro.config file: the Cloudflare adapter's own Vite plugin would clash with cloudflareTest.
export default getViteConfig(
	{
		plugins: [
			cloudflareTest(async () => ({
				config: './cloudflare.config.ts',
				main: './tests/test-worker.ts',
				miniflare: {
					// Test values for secrets, so tests never need a .dev.vars file.
					bindings: {
						TURNSTILE_SECRET: '1x0000000000000000000000000000000AA',
						TELEGRAM_BOT_TOKEN: 'test-telegram-token',
						EMAIL_API_KEY: 'test-email-key',
						IP_HASH_SALT: 'test-ip-salt',
						SESSION_SECRET: 'test-session-secret-at-least-32-characters',
						TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, 'migrations')),
					},
				},
			})),
		],
		test: {
			include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
			setupFiles: ['./tests/apply-migrations.ts'],
		},
	},
	{ configFile: false, logLevel: 'error', integrations: [preact()] },
);
