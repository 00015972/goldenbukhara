// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import preact from '@astrojs/preact';

export default defineConfig({
	output: 'server',
	// Admin sessions live in D1 (src/server/auth), so Astro's KV-backed sessions are off.
	session: false,
	// Photos are served from R2 at their uploaded size; no Cloudflare Images binding.
	adapter: cloudflare({ imageService: 'passthrough' }),
	integrations: [preact()],
	// Never inline bundled <script>s: the Content-Security-Policy (src/server/security/headers.ts) allows only files from this site.
	// BUILD_ID: a new value per build, so cached pages from the last deploy (with its old script names) are never served.
	vite: { build: { assetsInlineLimit: 0 }, define: { 'import.meta.env.BUILD_ID': JSON.stringify(Date.now().toString(36)) } },
});
