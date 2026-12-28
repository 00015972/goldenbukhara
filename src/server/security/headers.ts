/**
 * Hashes of the inline scripts Astro itself writes into pages with islands
 * (the `client:load` directive and the <astro-island> loader). Everything else
 * is a file from this site. tests/integration/headers.test.ts renders every
 * public page and fails, printing the new values, if Astro changes them.
 */
export const INLINE_SCRIPT_HASHES: readonly string[] = [
	"'sha256-1BvDVWLr3QCC20uHhUDi27eDFVJpk1uMQJGIWKUks2I='",
	"'sha256-xKBggZ2csD5Lp4tQr9izOLUTCZc1Nf4gged/rUHQ2+Y='",
];

const CSP = [
	"default-src 'self'",
	`script-src 'self' https://challenges.cloudflare.com ${INLINE_SCRIPT_HASHES.join(' ')}`.trim(),
	'frame-src https://challenges.cloudflare.com',
	"img-src 'self' data: blob:",
	"style-src 'self' 'unsafe-inline'",
	"connect-src 'self'",
	"base-uri 'self'",
	"form-action 'self'",
	"frame-ancestors 'none'",
].join('; ');

export function securityHeaders(): Record<string, string> {
	return {
		'Content-Security-Policy': CSP,
		'X-Content-Type-Options': 'nosniff',
		'Referrer-Policy': 'strict-origin-when-cross-origin',
		'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
	};
}

export const PUBLIC_CACHE_CONTROL = 'public, max-age=60, s-maxage=60';
/** Pages kept in the Worker's cache for 60 seconds and purged on every admin save. */
export const CACHED_PATHS: readonly string[] = ['/', '/order'];

/** The Worker's default cache; the DOM lib's CacheStorage type, which wins here, lacks `default`. */
export const defaultCache = (): Cache => (caches as unknown as { default: Cache }).default;

export const cacheKey = (origin: string, path: string) => new Request(new URL(path, origin).toString());

/** Drops the cached Home and order pages so an admin change shows at once. */
export async function purgePublicCache(origin: string): Promise<void> {
	await Promise.all(CACHED_PATHS.map((path) => defaultCache().delete(cacheKey(origin, path))));
}
