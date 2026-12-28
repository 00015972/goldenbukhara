import { defineConfig } from 'drizzle-kit';

// Generates SQL migrations only; they are applied with `npm run db:migrate:local`
// (cf d1 migrations apply) and in tests by tests/apply-migrations.ts.
export default defineConfig({
	dialect: 'sqlite',
	schema: './src/db/schema.ts',
	out: './migrations',
});
