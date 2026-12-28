/** Writes the drawn photo as `type`, like canvas.toBlob. Browsers that cannot write a type return PNG instead. */
export type Encode = (type: string, quality: number) => Promise<Blob | null>;

/** The photo types the server accepts (see src/server/media.ts). */
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

/** WebP where the browser can write it, otherwise JPEG (Safari on iPhone cannot write WebP). */
const PREFERRED = ['image/webp', 'image/jpeg'];
const QUALITY = 0.85;

/**
 * The resized photo to upload, or null to upload the original. The original
 * wins when it is already an accepted type and no larger; a type the server
 * would refuse (such as HEIC) is always converted.
 */
export async function chooseEncoding(encode: Encode, original: { type: string; size: number }): Promise<Blob | null> {
	for (const type of PREFERRED) {
		const blob = await encode(type, QUALITY);
		if (!blob || blob.type !== type) continue;
		return !ACCEPTED.includes(original.type) || blob.size < original.size ? blob : null;
	}
	return null;
}

/** File extension for an encoded photo. */
export const extensionFor = (type: string) => (type === 'image/webp' ? 'webp' : 'jpg');
