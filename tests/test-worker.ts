// The Worker the test runner loads. Tests import route modules and server code
// directly, so this stands in for Astro's server entry point.
export default {
	fetch(): Response {
		return new Response('test worker', { status: 404 });
	},
};
