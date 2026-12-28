// Prepares the local D1 database and secrets for `npm run test:e2e`, before the preview server starts.
// Local-only: it never touches the production database.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { adminInsertSql } from '../../src/server/auth/adminSql.ts';
import { seedStatements } from '../../src/db/seed.ts';
import { E2E_ADMIN, LOCAL_DB_ID } from './prepare-values.ts';

// Read by the preview server in `--mode e2e` (git-ignored). Turnstile's public always-pass test secret,
// a stub Telegram token (no chat ID is set, so no message leaves the machine) and the fake email sender.
writeFileSync(
	'.dev.vars.e2e',
	[
		'TURNSTILE_SECRET=1x0000000000000000000000000000000AA',
		'TELEGRAM_BOT_TOKEN=e2e-stub-token',
		'EMAIL_API_KEY=unused',
		'IP_HASH_SALT=e2e-ip-salt',
		'SESSION_SECRET=e2e-session-secret-not-for-production',
		'',
	].join('\n'),
);

const cf = (...args: string[]) => execFileSync('npx', ['cf', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
const sql = (statements: string) => cf('d1', 'raw', LOCAL_DB_ID, '--local', '--quiet', `--sql=${statements}`);

cf('d1', 'migrations', 'apply', LOCAL_DB_ID, '--local');
sql(seedStatements().join('\n'));
sql(await adminInsertSql(E2E_ADMIN.email, E2E_ADMIN.password));
// Earlier runs from 127.0.0.1 would otherwise hit the order rate limit and the sign-in lockout.
sql(`DELETE FROM rate_events; DELETE FROM login_attempts WHERE email = '${E2E_ADMIN.email}';`);
console.error('e2e: local database ready');
