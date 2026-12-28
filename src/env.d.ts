/// <reference types="@astrojs/cloudflare/types" />

// The Worker's `Env` (bindings, vars and secrets) is generated from
// cloudflare.config.ts into .cloudflare/types/index.d.ts by `npm run generate-types`.
// Import it in code as `import { env } from 'cloudflare:workers'`.
export type AppEnv = Cloudflare.Env;

declare global {
	interface ImportMetaEnv {
		/** A new value for every build (astro.config.mjs), used in the page-cache key. */
		readonly BUILD_ID?: string;
	}

	namespace App {
		interface Locals {
			/** Set by src/middleware.ts on every signed-in /admin request. */
			admin?: { userId: number; csrf: string };
		}
	}
}
