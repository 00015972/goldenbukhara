import { and, eq, gt } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { sessions } from '../../db/schema';
import { randomToken, sha256Hex } from './tokens';

export const SESSION_COOKIE = 'gb_session';
const SESSION_DAYS = 14;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

export function sessionCookie(token: string): string {
	return `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 24 * 60 * 60}`;
}

export function clearSessionCookie(): string {
	return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

function readCookie(header: string | null, name: string): string | null {
	if (!header) return null;
	for (const part of header.split(';')) {
		const [k, ...v] = part.trim().split('=');
		if (k === name) return v.join('=') || null;
	}
	return null;
}

export async function createSession(db: Db, userId: number, now: Date): Promise<{ token: string; cookie: string }> {
	const token = randomToken();
	await db.insert(sessions).values({
		idHash: await sha256Hex(token),
		userId,
		expiresAt: new Date(now.getTime() + SESSION_MS).toISOString(),
		createdAt: now.toISOString(),
	});
	return { token, cookie: sessionCookie(token) };
}

/** The signed-in user for this cookie, or null. A valid session is extended by 14 days from now. */
export async function getSession(db: Db, cookieHeader: string | null, now: Date): Promise<{ userId: number; token: string } | null> {
	const token = readCookie(cookieHeader, SESSION_COOKIE);
	if (!token || token.length > 128) return null;
	const idHash = await sha256Hex(token);
	const [row] = await db
		.update(sessions)
		.set({ expiresAt: new Date(now.getTime() + SESSION_MS).toISOString() })
		.where(and(eq(sessions.idHash, idHash), gt(sessions.expiresAt, now.toISOString())))
		.returning({ userId: sessions.userId });
	return row ? { userId: row.userId, token } : null;
}

export async function destroySession(db: Db, token: string): Promise<void> {
	await db.delete(sessions).where(eq(sessions.idHash, await sha256Hex(token)));
}

export async function destroyUserSessions(db: Db, userId: number): Promise<void> {
	await db.delete(sessions).where(eq(sessions.userId, userId));
}
