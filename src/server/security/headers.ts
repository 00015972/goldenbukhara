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

/** Browsers ask again every time, so the owner sees her saved changes on her own phone at once. */
export const BROWSER_CACHE_CONTROL = 'no-cache';
/** The Worker's stored copy of Home and the order page lives for 60 seconds (or until an admin save). */
export const WORKER_CACHE_CONTROL = 'public, max-age=60';
/** Set per build in astro.config.mjs, so a deploy never serves pages cached by the previous one. */
export const BUILD_ID: string = import.meta.env.BUILD_ID ?? 'dev';
/** Pages kept in the Worker's cache for 60 seconds and purged on every admin save. */
export const CACHED_PATHS: readonly string[] = ['/', '/order'];

/** The Worker's default cache; the DOM lib's CacheStorage type, which wins here, lacks `default`. */
export const defaultCache = (): Cache => (caches as unknown as { default: Cache }).default;

export const cacheKey = (origin: string, path: string) => {
	const url = new URL(path, origin);
	url.searchParams.set('build', BUILD_ID);
	return new Request(url.toString());
};

/** Drops the cached Home and order pages so an admin change shows at once. */
export async function purgePublicCache(origin: string): Promise<void> {
	await Promise.all(CACHED_PATHS.map((path) => defaultCache().delete(cacheKey(origin, path))));
}
