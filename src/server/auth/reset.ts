import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { passwordResets } from '../../db/schema';
import { getUserByEmail, setUserPassword } from '../repos/users';
import { normaliseEmail } from './login';
import { hashPassword } from './password';
import { destroyUserSessions } from './session';
import { randomToken, sha256Hex } from './tokens';

const RESET_MS = 30 * 60 * 1000;

/**
 * Emails a one-time reset link when the address belongs to an admin. Resolves the
 * same way either way, so the page never reveals whether an account exists.
 */
export async function requestPasswordReset(db: Db, email: string, now: Date, send: (link: string) => Promise<void>, siteUrl: string): Promise<void> {
	const user = await getUserByEmail(db, normaliseEmail(email));
	if (!user) return;
	const token = randomToken();
	await db.insert(passwordResets).values({
		tokenHash: await sha256Hex(token),
		userId: user.id,
		expiresAt: new Date(now.getTime() + RESET_MS).toISOString(),
		createdAt: now.toISOString(),
	});
	await send(`${new URL(siteUrl).origin}/admin/reset?token=${token}`);
}

/** Sets the new password if the token is unused and less than 30 minutes old, and signs out every session. */
export async function resetPassword(db: Db, token: string, newPassword: string, now: Date): Promise<boolean> {
	if (!token || token.length > 128) return false;
	const [claimed] = await db
		.update(passwordResets)
		.set({ usedAt: now.toISOString() })
		.where(and(eq(passwordResets.tokenHash, await sha256Hex(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, now.toISOString())))
		.returning({ userId: passwordResets.userId });
	if (!claimed) return false;
	await setUserPassword(db, claimed.userId, await hashPassword(newPassword), now);
	await destroyUserSessions(db, claimed.userId);
	return true;
}
