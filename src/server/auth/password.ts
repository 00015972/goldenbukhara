/**
 * PBKDF2-SHA256 through WebCrypto, stored as `pbkdf2$<iterations>$<salt b64>$<hash b64>`.
 *
 * 100,000 iterations, not the spec's 600,000: the site runs on the Workers free
 * plan (10 ms CPU per request) and 600,000 takes about 35 ms. The count is stored
 * in each hash, so it can be raised later without breaking existing passwords.
 */
export const PBKDF2_ITERATIONS = 100_000;
const MAX_ITERATIONS = 1_000_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

const encoder = new TextEncoder();

export function toBase64(bytes: Uint8Array): string {
	let s = '';
	for (const b of bytes) s += String.fromCharCode(b);
	return btoa(s);
}

function fromBase64(s: string): Uint8Array<ArrayBuffer> | null {
	try {
		return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
	} catch {
		return null;
	}
}

/** Compares two byte arrays in time that depends only on their length. */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
	return diff === 0;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
	const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, HASH_BITS);
	return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
	const hash = await derive(password, salt, PBKDF2_ITERATIONS);
	return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const [scheme, iter, saltB64, hashB64, ...rest] = stored.split('$');
	const iterations = Number(iter);
	if (scheme !== 'pbkdf2' || rest.length > 0 || !Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) return false;
	const salt = fromBase64(saltB64 ?? '');
	const expected = fromBase64(hashB64 ?? '');
	if (!salt || !expected || salt.length === 0 || expected.length === 0) return false;
	return constantTimeEqual(await derive(password, salt, iterations), expected);
}
