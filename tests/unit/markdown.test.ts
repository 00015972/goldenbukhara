import { describe, expect, it } from 'vitest';
import { renderLimitedMarkdown } from '../../src/lib/markdown';

describe('renderLimitedMarkdown', () => {
	it('renders italics inside a paragraph', () => {
		expect(renderLimitedMarkdown('*Kampir Devor* walls')).toBe('<p><em>Kampir Devor</em> walls</p>');
	});

	it('renders bold', () => {
		expect(renderLimitedMarkdown('a **x** b')).toBe('<p>a <strong>x</strong> b</p>');
	});

	it('splits paragraphs on blank lines and keeps single line breaks', () => {
		expect(renderLimitedMarkdown('one\n\n\ntwo\nthree')).toBe('<p>one</p>\n<p>two<br>three</p>');
	});

	it('escapes HTML', () => {
		expect(renderLimitedMarkdown('<script>alert(1)</script>')).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
	});

	it('leaves links as literal text', () => {
		expect(renderLimitedMarkdown('[a](javascript:x)')).toBe('<p>[a](javascript:x)</p>');
	});

	it('returns nothing for empty text', () => {
		expect(renderLimitedMarkdown('  \n ')).toBe('');
	});
});
