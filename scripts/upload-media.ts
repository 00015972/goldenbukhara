// Uploads the owner's photos from media-src/ to R2 and prints the SQL that uses them.
//
//   npm run media:upload -- [--local] [--dry-run] [--dir media-src] > media.sql
//
// Progress goes to stderr, so stdout is only SQL. Apply it with `cf d1 raw` (README, "Photos").
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { planMediaUpload } from './media-plan.ts';

const BUCKET = 'goldenbukhara-media';
const { values } = parseArgs({
	options: { local: { type: 'boolean', default: false }, 'dry-run': { type: 'boolean', default: false }, dir: { type: 'string', default: 'media-src' } },
});
const dir = values.dir;
const names = readdirSync(dir)
	.filter((name) => statSync(join(dir, name)).isFile())
	.sort();
const plan = await planMediaUpload(
	names.map((name) => ({ name, bytes: new Uint8Array(readFileSync(join(dir, name))) })),
	new Date().toISOString(),
);

for (const s of plan.skipped) console.error(`skipped ${s.name}: ${s.reason}`);
for (const u of plan.uploads) {
	const args = ['cf', 'r2', 'objects', 'put', u.key, '--bucket-name', BUCKET, '--file', join(dir, u.name), '--content-type', u.contentType, '--quiet'];
	if (values.local) args.push('--local');
	if (values['dry-run']) {
		console.error(`would run: npx ${args.join(' ')}`);
		continue;
	}
	console.error(`uploading ${u.name} → ${u.key}`);
	const result = spawnSync('npx', args, { stdio: ['ignore', 'ignore', 'inherit'] });
	if (result.status !== 0) {
		console.error(`Upload of ${u.name} failed; nothing after it was uploaded.`);
		process.exit(1);
	}
}
if (plan.uploads.length === 0) console.error(`No photos to upload in ${dir}/.`);
if (plan.sql) console.log(plan.sql);
