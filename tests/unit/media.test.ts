import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { checkImage, IMAGE_MAX_BYTES, putImage } from '../../src/server/media';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50]);

describe('checkImage', () => {
	it('accepts JPEG, PNG and WebP by their magic bytes', () => {
		expect(checkImage(JPEG, 'image/jpeg')).toEqual({ ok: true, ext: 'jpg' });
		expect(checkImage(PNG, 'image/png')).toEqual({ ok: true, ext: 'png' });
		expect(checkImage(WEBP, 'image/webp')).toEqual({ ok: true, ext: 'webp' });
	});

	it('rejects an SVG named .jpg', () => {
		const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
		expect(checkImage(svg, 'image/jpeg')).toEqual({ ok: false, error: 'Please upload a JPG, PNG or WebP image.' });
	});

	it('rejects a declared SVG type even with image bytes', () => {
		expect(checkImage(PNG, 'image/svg+xml')).toEqual({ ok: false, error: 'Please upload a JPG, PNG or WebP image.' });
	});

	it('rejects files over 5 MB', () => {
		const big = new Uint8Array(IMAGE_MAX_BYTES + 1);
		big.set(JPEG);
		expect(checkImage(big, 'image/jpeg')).toEqual({ ok: false, error: 'Images must be 5 MB or smaller.' });
		const edge = new Uint8Array(IMAGE_MAX_BYTES);
		edge.set(JPEG);
		expect(checkImage(edge, 'image/jpeg').ok).toBe(true);
	});
});

describe('putImage', () => {
	it('stores the file in R2 under a random img/ key with its content type', async () => {
		const key = await putImage(env, new File([PNG], 'photo.png', { type: 'image/png' }));
		expect(key).toMatch(/^img\/[0-9a-f]{16}\.png$/);
		const object = await env.MEDIA.get(key);
		expect(object?.httpMetadata?.contentType).toBe('image/png');
		expect(new Uint8Array(await object!.arrayBuffer())).toEqual(PNG);
	});

	it('throws the check error for a bad file', async () => {
		await expect(putImage(env, new File(['<svg/>'], 'x.jpg', { type: 'image/jpeg' }))).rejects.toThrow('Please upload a JPG, PNG or WebP image.');
	});
});
