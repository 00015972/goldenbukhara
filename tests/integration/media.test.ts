import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { mediaUrl } from '../../src/lib/media';
import { GET } from '../../src/pages/media/[...key]';

function get(key: string) {
	return GET({ params: { key }, request: new Request(`http://localhost/media/${key}`) } as unknown as Parameters<typeof GET>[0]);
}

describe('GET /media/[...key]', () => {
	it('serves an R2 object with a long cache lifetime', async () => {
		await env.MEDIA.put('dishes/plov-1.jpg', new Uint8Array([1, 2, 3]), { httpMetadata: { contentType: 'image/jpeg' } });
		const response = await get('dishes/plov-1.jpg');

		expect(response.status).toBe(200);
		expect(response.headers.get('Content-Type')).toBe('image/jpeg');
		expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
	});

	it('answers 404 for a missing key', async () => {
		expect((await get('dishes/missing.jpg')).status).toBe(404);
	});
});

describe('mediaUrl', () => {
	it('maps a key to its /media path, and no key to null', () => {
		expect(mediaUrl('dishes/plov 1.jpg')).toBe('/media/dishes/plov%201.jpg');
		expect(mediaUrl(null)).toBeNull();
		expect(mediaUrl('')).toBeNull();
	});
});
