import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';

export const prerender = false;

export const GET: APIRoute = async () => {
	const row = await env.DB.prepare('SELECT 1 AS db').first<{ db: number }>();
	return Response.json({ ok: true, db: row?.db ?? null });
};
