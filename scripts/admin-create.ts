// Prints SQL that creates the admin account (or sets its password if it exists).
//
//   npm run admin:create -- --email owner@example.com --password 'a long password'
//
// Run the printed SQL against D1, for example:
//   npx cf d1 raw <database id> --sql "<printed SQL>"
// Nothing is sent anywhere by this script; the password is only hashed locally.
import { parseArgs } from 'node:util';
import { adminInsertSql } from '../src/server/auth/adminSql.ts';
import { PASSWORD_MIN } from '../src/server/auth/passwordRules.ts';

const { values } = parseArgs({ options: { email: { type: 'string' }, password: { type: 'string' } } });
if (!values.email || !values.password) {
	console.error('Usage: npm run admin:create -- --email <email> --password <password>');
	process.exit(1);
}
if (values.password.length < PASSWORD_MIN) {
	console.error(`The password needs at least ${PASSWORD_MIN} characters.`);
	process.exit(1);
}
console.log(await adminInsertSql(values.email, values.password));
