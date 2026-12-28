export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 256;

/** The error for a new password and its confirmation, or null when it is acceptable. */
export function newPasswordError(password: string, confirm: string): string | null {
	if (password.length < PASSWORD_MIN) return `Please choose a password of at least ${PASSWORD_MIN} characters.`;
	if (password.length > PASSWORD_MAX) return `Please choose a password of at most ${PASSWORD_MAX} characters.`;
	if (password !== confirm) return 'The two passwords do not match.';
	return null;
}
