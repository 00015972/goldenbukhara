import { fireEvent, render, screen, within } from '@testing-library/preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ReviewForm, { REVIEW_CONSENT_LABEL, REVIEW_THANKS } from '../../src/components/review/ReviewForm';

let reset: ReturnType<typeof vi.fn>;

beforeEach(() => {
	let widget: { callback: (t: string) => void } | null = null;
	let n = 0;
	reset = vi.fn(() => widget?.callback(`tok-${++n}`));
	vi.stubGlobal('turnstile', {
		render: vi.fn((_el: HTMLElement, options: { callback: (t: string) => void }) => {
			widget = options;
			options.callback(`tok-${++n}`);
			return 'w';
		}),
		reset,
	});
});

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function fillIn() {
	fireEvent.input(screen.getByLabelText('Name (first name and last initial)'), { target: { value: 'Dilnoza R.' } });
	fireEvent.input(screen.getByLabelText('Dish or event (optional)'), { target: { value: 'Family party' } });
	fireEvent.input(screen.getByLabelText('Your review'), { target: { value: 'Wonderful plov.' } });
	fireEvent.click(screen.getByLabelText(REVIEW_CONSENT_LABEL));
}

describe('ReviewForm', () => {
	it('limits the review to 600 characters and uses the spec consent text', () => {
		render(<ReviewForm turnstileSiteKey="k" />);
		expect((screen.getByLabelText('Your review') as HTMLTextAreaElement).maxLength).toBe(600);
		expect(REVIEW_CONSENT_LABEL).toBe('Golden Bukhara may publish my review with my first name');
	});

	it('posts the review once and thanks the customer on 201', async () => {
		const fetchMock = vi.fn().mockResolvedValue(json(201, { ok: true }));
		vi.stubGlobal('fetch', fetchMock);
		render(<ReviewForm turnstileSiteKey="k" />);
		fillIn();

		fireEvent.click(screen.getByRole('button', { name: 'Send review' }));
		fireEvent.click(screen.getByRole('button', { name: 'Send review' }));

		expect(await screen.findByText(REVIEW_THANKS)).toBeTruthy();
		expect(REVIEW_THANKS).toBe('Thank you. Your review will appear once we have read it.');
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0][0]).toBe('/api/reviews');
		expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
			authorName: 'Dilnoza R.',
			context: 'Family party',
			body: 'Wonderful plov.',
			consent: true,
			turnstileToken: 'tok-1',
		});
		expect(screen.queryByRole('button', { name: 'Send review' })).toBeNull();
	});

	it('shows field errors next to their inputs on 400 and renews the security check', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(400, { errors: { body: 'Please write your review.', consent: 'Please agree that we may show your review on our website.' } })));
		render(<ReviewForm turnstileSiteKey="k" />);
		fireEvent.click(screen.getByRole('button', { name: 'Send review' }));

		const error = await screen.findByText('Please write your review.');
		const review = screen.getByLabelText('Your review');
		expect(review.getAttribute('aria-invalid')).toBe('true');
		expect(review.getAttribute('aria-describedby')).toBe(error.id);
		expect(screen.getByText('Please agree that we may show your review on our website.')).toBeTruthy();
		expect(reset).toHaveBeenCalledTimes(1);
	});

	it('shows the server message when the daily limit is reached', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(429, { message: 'Please try again tomorrow.' })));
		render(<ReviewForm turnstileSiteKey="k" />);
		fillIn();
		fireEvent.click(screen.getByRole('button', { name: 'Send review' }));
		expect(within(await screen.findByRole('alert')).getByText('Please try again tomorrow.')).toBeTruthy();
	});
});
