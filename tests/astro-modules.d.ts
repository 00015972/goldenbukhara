// Plain `tsc` cannot read .astro files (only `astro check` can), so tests that
// render a page through the container API see each .astro import as a component.
declare module '*.astro' {
	import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
	const component: AstroComponentFactory;
	export default component;
}
