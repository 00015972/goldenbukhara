import { escapeHtml } from './html';

/**
 * Renders the owner's page texts: paragraphs (blank lines), line breaks,
 * *italic* and **bold** only. Everything else, links and HTML included, is
 * shown as literal text, so admin text cannot inject markup or scripts.
 */
export function renderLimitedMarkdown(src: string): string {
	return src
		.replace(/\r\n?/g, '\n')
		.split(/\n\s*\n/)
		.map((p) => p.trim())
		.filter(Boolean)
		.map((p) => {
			const inline = escapeHtml(p)
				.replace(/\*\*(?=\S)(.+?)\*\*/g, '<strong>$1</strong>')
				.replace(/\*(?=\S)(.+?)\*/g, '<em>$1</em>')
				.replace(/\n/g, '<br>');
			return `<p>${inline}</p>`;
		})
		.join('\n');
}

/** The paragraphs of a page text, each rendered on its own. */
export function renderParagraphs(src: string): string[] {
	return renderLimitedMarkdown(src)
		.split('\n')
		.filter(Boolean);
}
