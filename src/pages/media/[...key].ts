import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';

export const prerender = false;

/** Streams a photo from R2. Keys are never reused for new content, so responses are cached for a year. */
export const GET: APIRoute = async ({ params }) => {
	const key = params.key;
	if (!key) return new Response('Not found', { status: 404 });
	const object = await env.MEDIA.get(key);
	if (!object) return new Response('Not found', { status: 404 });

	const headers = new Headers();
	object.writeHttpMetadata(headers);
	headers.set('ETag', object.httpEtag);
	headers.set('Cache-Control', 'public, max-age=31536000, immutable');
	headers.set('X-Content-Type-Options', 'nosniff');
	return new Response(object.body, { headers });
};
