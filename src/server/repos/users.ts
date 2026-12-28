import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { adminUsers } from '../../db/schema';

export type AdminUser = typeof adminUsers.$inferSelect;

export async function getUserByEmail(db: Db, email: string): Promise<AdminUser | undefined> {
	return db.query.adminUsers.findFirst({ where: eq(adminUsers.email, email.trim().toLowerCase()) });
}

export async function getUserById(db: Db, id: number): Promise<AdminUser | undefined> {
	return db.query.adminUsers.findFirst({ where: eq(adminUsers.id, id) });
}

export async function createUser(db: Db, email: string, passwordHash: string): Promise<number> {
	const [row] = await db.insert(adminUsers).values({ email: email.trim().toLowerCase(), passwordHash }).returning({ id: adminUsers.id });
	return row.id;
}

export async function setUserPassword(db: Db, id: number, passwordHash: string, now: Date): Promise<void> {
	await db.update(adminUsers).set({ passwordHash, updatedAt: now.toISOString() }).where(eq(adminUsers.id, id));
}

export async function setUserEmail(db: Db, id: number, email: string, now: Date): Promise<void> {
	await db.update(adminUsers).set({ email: email.trim().toLowerCase(), updatedAt: now.toISOString() }).where(eq(adminUsers.id, id));
}
