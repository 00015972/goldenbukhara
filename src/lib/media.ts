/** The public URL of an R2 photo, or null when there is no photo. */
export function mediaUrl(key: string | null | undefined): string | null {
	if (!key) return null;
	return `/media/${key.split('/').map(encodeURIComponent).join('/')}`;
}
