// Prints the seed SQL (spec §10). Used by `npm run db:seed:local`; safe to run
// more than once, because every insert skips rows that already exist.
import { seedStatements } from '../src/db/seed.ts';

process.stdout.write(`${seedStatements().join('\n')}\n`);
