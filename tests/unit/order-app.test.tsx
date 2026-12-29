import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OrderApp from '../../src/components/order/OrderApp';
import type { OrderAppProps } from '../../src/components/order/types';
import { ORDER_COOK_AFTER_PAYMENT, ORDER_NOT_CONFIRMED_INTRO, TURNSTILE_ERROR } from '../../src/lib/orderCopy';

const CART_KEY = 'gb-cart-v1';

function props(overrides: Partial<OrderAppProps> = {}): OrderAppProps {
	return {
		catalog: {
			items: [
				{ id: 1, name: 'Oshi Sofi', subtitle: 'Bukharian Plov', shortDescription: 'Rice pilaf with beef.', priceCents: 1500, unitLabel: 'portion', photoUrl: null, isAvailable: true, isVisible: true },
				{ id: 3, name: 'Beef Samsa', subtitle: null, shortDescription: 'Baked pastry with beef.', priceCents: 700, unitLabel: 'each', photoUrl: null, isAvailable: true, isVisible: true },
				{ id: 5, name: 'Spinach & Cheese Samsa', subtitle: null, shortDescription: 'Spinach and cheese.', priceCents: 700, unitLabel: 'each', photoUrl: null, isAvailable: false, isVisible: true },
			],
			packages: [{ id: 1, name: 'Bukharian Plov Feast', contents: '1 plov with salad + 1 pakhlava per person', priceFor3Cents: 5700, priceFor5Cents: 9500, isVisible: true }],
		},
		settings: {
			minOrderCents: 5000,
			noticeHours: 48,
			ordersPaused: false,
			ordersPausedMessage: 'We are not taking online orders at the moment.',
			deliveryText: 'Delivery is by arrangement.',
		},
		packagesNote: '',
		turnstileSiteKey: 'test-site-key',
		minDate: '2027-01-12',
		...overrides,
	};
}

type TurnstileOptions = { callback: (token: string) => void };
let widget: TurnstileOptions | null;
let tokenCount: number;

beforeEach(() => {
	widget = null;
	tokenCount = 0;
	const nextToken = () => widget?.callback(`tok-${++tokenCount}`);
	vi.stubGlobal('turnstile', {
		render: vi.fn((_el: HTMLElement, options: TurnstileOptions) => {
			widget = options;
			nextToken();
			return 'widget-1';
		}),
		reset: vi.fn(() => nextToken()),
	});
});

const summary = () => screen.getByRole('complementary', { name: 'Your order' });
const subtotal = () => document.getElementById('sum-total')?.textContent;
const requestButton = () => screen.getByRole('button', { name: 'Request order' });
const sentBody = (fetchMock: ReturnType<typeof vi.fn>, call: number) => JSON.parse(fetchMock.mock.calls[call][1].body as string);

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('OrderApp quantities and packages', () => {
	it('starts at 0, adds a dish and shows it in the summary', () => {
		render(<OrderApp {...props()} />);
		const less = screen.getByRole('button', { name: 'One less Beef Samsa' }) as HTMLButtonElement;
		expect(less.disabled).toBe(true);

		fireEvent.click(screen.getByRole('button', { name: 'One more Beef Samsa' }));

		expect(less.disabled).toBe(false);
		expect(within(summary()).getByText('Beef Samsa')).toBeTruthy();
		expect(within(summary()).getByText('1 × NZ$7')).toBeTruthy();
		expect(subtotal()).toBe('NZ$7');
	});

	it('adds a family package for 3 as its own line', () => {
		render(<OrderApp {...props()} />);
		fireEvent.click(screen.getByRole('button', { name: 'Add for 3 · NZ$57' }));
		expect(within(summary()).getByText('Bukharian Plov Feast, for 3')).toBeTruthy();
		expect(subtotal()).toBe('NZ$57');
	});

	it('greys out a sold-out dish and disables its + button', () => {
		render(<OrderApp {...props()} />);
		const more = screen.getByRole('button', { name: 'One more Spinach & Cheese Samsa' }) as HTMLButtonElement;
		expect(more.disabled).toBe(true);
		expect(screen.getByText('Sold out')).toBeTruthy();
	});
});

describe('OrderApp details form', () => {
	it('shows the address field only for delivery', () => {
		render(<OrderApp {...props()} />);
		expect(screen.queryByLabelText('Delivery address')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Delivery' }));
		expect(screen.getByLabelText('Delivery address')).toBeTruthy();
	});

	it('sets the date picker minimum from the minDate prop', () => {
		render(<OrderApp {...props()} />);
		expect((screen.getByLabelText('Preferred date') as HTMLInputElement).min).toBe('2027-01-12');
	});

	it('shows the paused message and no form while orders are paused', () => {
		render(<OrderApp {...props({ settings: { ...props().settings, ordersPaused: true } })} />);
		expect(screen.getByText('We are not taking online orders at the moment.')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Request order' })).toBeNull();
	});
});

describe('OrderApp saved cart', () => {
	it('drops a dish that is no longer on the menu without a notice', async () => {
		localStorage.setItem(CART_KEY, JSON.stringify([{ kind: 'item', id: 99, quantity: 2 }, { kind: 'item', id: 3, quantity: 1 }]));
		render(<OrderApp {...props()} />);
		await waitFor(() => expect(within(summary()).getByText('Beef Samsa')).toBeTruthy());
		expect(subtotal()).toBe('NZ$7');
		expect(screen.queryByText(/was removed from your order/)).toBeNull();
	});

	it('removes a sold-out dish with a notice', async () => {
		localStorage.setItem(CART_KEY, JSON.stringify([{ kind: 'item', id: 5, quantity: 2 }]));
		render(<OrderApp {...props()} />);
		expect(await screen.findByText('Spinach & Cheese Samsa is sold out today and was removed from your order.')).toBeTruthy();
		expect(subtotal()).toBe('NZ$0');
	});

	it('saves the cart as the customer changes it', () => {
		render(<OrderApp {...props()} />);
		fireEvent.click(screen.getByRole('button', { name: 'One more Beef Samsa' }));
		expect(JSON.parse(localStorage.getItem(CART_KEY) ?? '[]')).toEqual([{ kind: 'item', id: 3, quantity: 1 }]);
	});
});

describe('OrderApp request', () => {
	it('sends one request when Request order is pressed twice quickly', () => {
		const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
		vi.stubGlobal('fetch', fetchMock);
		render(<OrderApp {...props()} />);
		fireEvent.click(screen.getByRole('button', { name: 'One more Beef Samsa' }));

		fireEvent.click(requestButton());
		fireEvent.click(requestButton());

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const body = sentBody(fetchMock, 0);
		expect(body.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
		expect(body.lines).toEqual([{ kind: 'item', id: 3, quantity: 1 }]);
		expect(body.turnstileToken).toBe('tok-1');
	});

	it('keeps the same clientRequestId when retrying after a network error, with a fresh security token', async () => {
		const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(json(400, { errors: {} }));
		vi.stubGlobal('fetch', fetchMock);
		render(<OrderApp {...props()} />);
		fireEvent.click(screen.getByRole('button', { name: 'One more Beef Samsa' }));

		fireEvent.click(requestButton());
		await screen.findByText(/could not send your request/);
		fireEvent.click(requestButton());
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

		expect(sentBody(fetchMock, 1).clientRequestId).toBe(sentBody(fetchMock, 0).clientRequestId);
		expect(sentBody(fetchMock, 1).turnstileToken).toBe('tok-2');
	});

	it('starts a new clientRequestId when the order is changed after a network error', async () => {
		const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(json(400, { errors: {} }));
		vi.stubGlobal('fetch', fetchMock);
		render(<OrderApp {...props()} />);
		fireEvent.click(screen.getByRole('button', { name: 'One more Beef Samsa' }));

		fireEvent.click(requestButton());
		await screen.findByText(/could not send your request/);
		fireEvent.click(screen.getAllByRole('button', { name: 'One more Beef Samsa' })[0]);
		fireEvent.click(requestButton());
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

		expect(sentBody(fetchMock, 1).lines).toEqual([{ kind: 'item', id: 3, quantity: 2 }]);
		expect(sentBody(fetchMock, 1).clientRequestId).not.toBe(sentBody(fetchMock, 0).clientRequestId);
	});

	it('shows the server’s number, lines and subtotal on 201, clears the cart, and starts a new id afterwards', async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				json(201, {
					number: 'GB-0042',
					lines: [{ kind: 'item', refId: 3, size: null, name: 'Beef Samsa', unitPriceCents: 800, quantity: 2, lineTotalCents: 1600 }],
					subtotalCents: 1600,
					fulfilment: 'collection',
					date: '2027-01-14',
					time: '12:30',
				}),
			)
			.mockReturnValue(new Promise<Response>(() => {}));
		vi.stubGlobal('fetch', fetchMock);
		render(<OrderApp {...props()} />);
		fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Aziza' } });
		fireEvent.click(screen.getByRole('button', { name: 'One more Beef Samsa' }));
		fireEvent.click(requestButton());

		expect(await screen.findByText(/GB-0042/)).toBeTruthy();
		expect(screen.getByText('Thank you, Aziza. We have received your order request.')).toBeTruthy();
		expect(screen.getByText('2 × NZ$8')).toBeTruthy();
		expect(screen.getAllByText('NZ$16').length).toBeGreaterThan(0);
		expect(screen.getByText(ORDER_NOT_CONFIRMED_INTRO)).toBeTruthy();
		expect(screen.getByText(ORDER_COOK_AFTER_PAYMENT)).toBeTruthy();
		expect(screen.getByText('Collection · Thu 14 Jan 2027 at 12:30')).toBeTruthy();
		expect(JSON.parse(localStorage.getItem(CART_KEY) ?? '[]')).toEqual([]);

		fireEvent.click(screen.getByRole('button', { name: 'Start a new request' }));
		fireEvent.click(screen.getByRole('button', { name: 'One more Beef Samsa' }));
		fireEvent.click(requestButton());
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
		expect(sentBody(fetchMock, 1).clientRequestId).not.toBe(sentBody(fetchMock, 0).clientRequestId);
	});

	it('shows field errors next to their inputs on 400 and keeps the cart', async () => {
		const fetchMock = vi.fn().mockResolvedValue(
			json(400, {
				errors: {
					'customer.phone': 'Please enter a phone number (7 to 20 digits, spaces or +).',
					lines: 'Orders of separate dishes need to be at least NZ$50. Add more, or choose a family package.',
				},
			}),
		);
		vi.stubGlobal('fetch', fetchMock);
		render(<OrderApp {...props()} />);
		fireEvent.click(screen.getByRole('button', { name: 'One more Beef Samsa' }));
		fireEvent.click(requestButton());

		const phoneError = await screen.findByText('Please enter a phone number (7 to 20 digits, spaces or +).');
		const phone = screen.getByLabelText('Phone');
		expect(phone.getAttribute('aria-invalid')).toBe('true');
		expect(phone.getAttribute('aria-describedby')).toBe(phoneError.id);
		expect(within(screen.getByRole('alert')).getByText(/Orders of separate dishes need to be at least NZ\$50/)).toBeTruthy();
		expect(within(summary()).getByText('Beef Samsa')).toBeTruthy();
		expect(JSON.parse(localStorage.getItem(CART_KEY) ?? '[]')).toEqual([{ kind: 'item', id: 3, quantity: 1 }]);
	});

	it('shows the server message for a paused or rate-limited request', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(429, { message: 'Too many order requests from your connection.' })));
		render(<OrderApp {...props()} />);
		fireEvent.click(screen.getByRole('button', { name: 'One more Beef Samsa' }));
		fireEvent.click(requestButton());
		expect(await screen.findByText('Too many order requests from your connection.')).toBeTruthy();
	});

	it('does not send an empty order', () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		render(<OrderApp {...props()} />);
		fireEvent.click(requestButton());
		expect(fetchMock).not.toHaveBeenCalled();
		expect(within(screen.getByRole('alert')).getByText('Please add at least one dish or package to your order.')).toBeTruthy();
	});

	it('asks for the security check when there is no token yet', () => {
		vi.stubGlobal('turnstile', { render: vi.fn(() => 'widget-1'), reset: vi.fn() });
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		render(<OrderApp {...props()} />);
		fireEvent.click(screen.getByRole('button', { name: 'One more Beef Samsa' }));
		fireEvent.click(requestButton());
		expect(fetchMock).not.toHaveBeenCalled();
		expect(within(screen.getByRole('alert')).getByText(TURNSTILE_ERROR)).toBeTruthy();
	});
});
