import { describe, expect, it } from 'vitest';
import { chooseEncoding, type Encode } from '../../src/lib/shrinkImage';

/** An encoder like a browser's canvas.toBlob: `supports` lists the types it can really write; others come back as PNG. */
function encoder(supports: string[], size: number): Encode & { asked: string[] } {
	const asked: string[] = [];
	const encode = async (type: string) => {
		asked.push(type);
		const actual = supports.includes(type) ? type : 'image/png';
		return new Blob([new Uint8Array(size)], { type: actual });
	};
	return Object.assign(encode, { asked });
}

const photo = (type: string, size: number) => ({ type, size });

describe('chooseEncoding', () => {
	it('uses WebP when the browser can write it and it is smaller', async () => {
		const blob = await chooseEncoding(encoder(['image/webp', 'image/jpeg'], 300), photo('image/jpeg', 4_000_000));
		expect(blob?.type).toBe('image/webp');
	});

	it('falls back to JPEG when the browser cannot write WebP (Safari on iPhone)', async () => {
		const encode = encoder(['image/jpeg'], 300);
		const blob = await chooseEncoding(encode, photo('image/jpeg', 4_000_000));
		expect(blob?.type).toBe('image/jpeg');
		expect(encode.asked).toEqual(['image/webp', 'image/jpeg']);
	});

	it('keeps the original when shrinking does not make it smaller', async () => {
		expect(await chooseEncoding(encoder(['image/webp'], 5_000), photo('image/png', 4_000))).toBeNull();
	});

	it('converts a photo the server would refuse (HEIC) even when the result is larger', async () => {
		const blob = await chooseEncoding(encoder(['image/jpeg'], 5_000), photo('image/heic', 4_000));
		expect(blob?.type).toBe('image/jpeg');
	});
});
