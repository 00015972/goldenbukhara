import { defineConfig, devices } from '@playwright/test';

// The site runs as a production build (`--mode e2e` keeps the local D1 database and reads .dev.vars.e2e).
// prepare.ts runs inside the web server command because Playwright starts webServer before globalSetup.
export default defineConfig({
	testDir: 'tests/e2e',
	fullyParallel: false,
	workers: 1,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
	use: { baseURL: 'http://localhost:4321', trace: 'retain-on-failure' },
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: {
		command: 'node tests/e2e/prepare.ts && npx astro build --mode e2e && npx astro preview --mode e2e --ignore-lock',
		url: 'http://localhost:4321/health',
		reuseExistingServer: false,
		timeout: 240_000,
		stdout: 'ignore',
		stderr: 'pipe',
	},
});
