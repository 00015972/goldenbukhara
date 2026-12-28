import { and, count, eq, gt, lt } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { loginAttempts } from '../../db/schema';
import { getUserByEmail } from '../repos/users';
import { verifyPassword } from './password';

export const LOCK_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;
const KEEP_ATTEMPTS_MS = 24 * 60 * 60 * 1000;
export const LOGIN_INVALID = 'Email or password is incorrect.';
export const LOGIN_LOCKED = 'Too many attempts. Please try again in 15 minutes.';

/** Verified against when the email is unknown, so both cases take the same time. */
const DUMMY_HASH = 'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

/**
 * Five failed attempts for one email, or from one IP, within 15 minutes lock
 * sign-in for that email or IP until the oldest of them is 15 minutes old.
 */
export async function attemptLogin(
	db: Db,
	email: string,
	password: string,
	ipHash: string,
	now: Date,
): Promise<{ ok: true; userId: number } | { ok: false; reason: 'invalid' | 'locked' }> {
	const address = normaliseEmail(email);
	const since = new Date(now.getTime() - LOCK_MS).toISOString();
	const failures = (where: ReturnType<typeof eq>) =>
		db
			.select({ n: count() })
			.from(loginAttempts)
			.where(and(where, eq(loginAttempts.ok, false), gt(loginAttempts.at, since)));
	const [[byEmail], [byIp]] = await Promise.all([failures(eq(loginAttempts.email, address)), failures(eq(loginAttempts.ipHash, ipHash))]);
	if (byEmail.n >= LOCK_ATTEMPTS || byIp.n >= LOCK_ATTEMPTS) return { ok: false, reason: 'locked' };

	const user = await getUserByEmail(db, address);
	const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
	const success = ok && user !== undefined;

	await db.batch([
		db.insert(loginAttempts).values({ email: address, ipHash, at: now.toISOString(), ok: success }),
		db.delete(loginAttempts).where(lt(loginAttempts.at, new Date(now.getTime() - KEEP_ATTEMPTS_MS).toISOString())),
	]);
	return success ? { ok: true, userId: user.id } : { ok: false, reason: 'invalid' };
}

