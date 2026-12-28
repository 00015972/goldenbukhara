// Run by `npm run deploy` before `cf deploy`: refuses a production deploy that would
// break ordering (Turnstile test key) or customer emails (no provider). README, "Deploy".
const problems: string[] = [];
const siteKey = process.env.TURNSTILE_SITE_KEY ?? '';
if (!siteKey || siteKey.startsWith('1x0000') || siteKey.startsWith('2x0000') || siteKey.startsWith('3x0000')) {
	problems.push('TURNSTILE_SITE_KEY must be the real site key from the Turnstile dashboard.');
}
if (!['cloudflare', 'resend'].includes(process.env.EMAIL_PROVIDER ?? '')) {
	problems.push('EMAIL_PROVIDER must be "cloudflare" or "resend".');
}
if (problems.length > 0) {
	console.error(`Not deploying:\n- ${problems.join('\n- ')}`);
	process.exit(1);
}
console.error(`Deploying with EMAIL_PROVIDER=${process.env.EMAIL_PROVIDER}, SITE_URL=${process.env.SITE_URL ?? 'https://goldenbukhara.nz'}`);
