import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import * as schema from './schema';

export type Db = DrizzleD1Database<typeof schema>;

/** A Drizzle client over the Worker's D1 binding. Pass env in; server code never imports it. */
export function getDb(env: { DB: D1Database }): Db {
	return drizzle(env.DB, { schema });
}

export function nowIso(): string {
	return new Date().toISOString();
}
