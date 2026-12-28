const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** True only when Cloudflare confirms the token. Any error counts as a failed check. */
export async function verifyTurnstile(token: string, secret: string, ip: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
	try {
		const form = new FormData();
		form.append('secret', secret);
		form.append('response', token);
		if (ip) form.append('remoteip', ip);
		const response = await fetchImpl(SITEVERIFY, { method: 'POST', body: form });
		if (!response.ok) return false;
		const body = (await response.json()) as { success?: boolean };
		return body.success === true;
	} catch {
		return false;
	}
}
