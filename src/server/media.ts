export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPE_ERROR = 'Please upload a JPG, PNG or WebP image.';
export const IMAGE_SIZE_ERROR = 'Images must be 5 MB or smaller.';

export type ImageExt = 'jpg' | 'png' | 'webp';
export type ImageCheck = { ok: true; ext: ImageExt } | { ok: false; error: string };

const CONTENT_TYPE: Record<ImageExt, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
/** Types a browser may declare for these images; '' and octet-stream mean "unknown" and fall back to the bytes. */
const DECLARED_OK = new Set(['', 'application/octet-stream', 'image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp']);

const startsWith = (bytes: Uint8Array, sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);

function sniff(bytes: Uint8Array): ImageExt | null {
	if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpg';
	if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
	if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
	return null;
}

/** Checks an upload by its magic bytes (never by its name) and the 5 MB limit. */
export function checkImage(bytes: Uint8Array, declaredType: string): ImageCheck {
	if (bytes.byteLength > IMAGE_MAX_BYTES) return { ok: false, error: IMAGE_SIZE_ERROR };
	const ext = sniff(bytes);
	if (!ext || !DECLARED_OK.has(declaredType.toLowerCase())) return { ok: false, error: IMAGE_TYPE_ERROR };
	return { ok: true, ext };
}

export class ImageError extends Error {}

function randomHex(bytes: number): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Stores a checked image in R2 and returns its new key, `img/<16 hex>.<ext>`. Throws ImageError when the file is not allowed. */
export async function putImage(env: Pick<Cloudflare.Env, 'MEDIA'>, file: File): Promise<string> {
	if (file.size > IMAGE_MAX_BYTES) throw new ImageError(IMAGE_SIZE_ERROR);
	const bytes = new Uint8Array(await file.arrayBuffer());
	const check = checkImage(bytes, file.type);
	if (!check.ok) throw new ImageError(check.error);
	const key = `img/${randomHex(8)}.${check.ext}`;
	await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: CONTENT_TYPE[check.ext] } });
	return key;
}

/** Deletes a replaced photo. Failures are ignored: an orphaned object costs nothing visible. */
export async function deleteImage(env: Pick<Cloudflare.Env, 'MEDIA'>, key: string | null | undefined): Promise<void> {
	if (!key) return;
	try {
		await env.MEDIA.delete(key);
	} catch {
		// ignore
	}
}
