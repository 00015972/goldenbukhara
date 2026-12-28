import { describe, expect, it } from 'vitest';
import { hashPassword, PBKDF2_ITERATIONS, verifyPassword } from '../../src/server/auth/password';

describe('hashPassword / verifyPassword', () => {
	it('round-trips and rejects a wrong password', async () => {
		const stored = await hashPassword('saffron-and-cumin');
		expect(await verifyPassword('saffron-and-cumin', stored)).toBe(true);
		expect(await verifyPassword('saffron-and-cumim', stored)).toBe(false);
	});

	it('stores pbkdf2$iterations$salt$hash with a fresh salt each time', async () => {
		const a = await hashPassword('same password');
		const b = await hashPassword('same password');
		expect(a).not.toBe(b);
		expect(a).toMatch(new RegExp(`^pbkdf2\\$${PBKDF2_ITERATIONS}\\$[A-Za-z0-9+/]{22}==\\$[A-Za-z0-9+/]{43}=$`));
	});

	it('uses the iteration count stored in the hash', async () => {
		const stored = await hashPassword('plov');
		const [, , salt, hash] = stored.split('$');
		expect(await verifyPassword('plov', `pbkdf2$1000$${salt}$${hash}`)).toBe(false);
	});

	it('returns false for a malformed stored value', async () => {
		for (const bad of ['', 'plain', 'pbkdf2$abc$x$y', 'bcrypt$10$x$y', 'pbkdf2$0$AAAA$AAAA']) {
			expect(await verifyPassword('anything', bad)).toBe(false);
		}
	});
});
