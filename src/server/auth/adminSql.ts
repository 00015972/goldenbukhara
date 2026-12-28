import { hashPassword } from './password.ts';

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** SQL that creates the admin account, or sets its password if the email already exists. */
export async function adminInsertSql(email: string, password: string): Promise<string> {
	const hash = await hashPassword(password);
	return [
		`INSERT INTO admin_users (email, password_hash) VALUES (${quote(email.trim().toLowerCase())}, ${quote(hash)})`,
		`ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');`,
	].join('\n');
}
