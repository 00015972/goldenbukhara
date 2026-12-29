import type { RefObject, TargetedEvent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatNzd } from '../../lib/money';
import { describeFulfilment, ORDER_COOK_AFTER_PAYMENT, ORDER_NOT_CONFIRMED_INTRO, PRIVACY_NOTE, TURNSTILE_ERROR } from '../../lib/orderCopy';
import { priceCart, type PricedLine } from '../../lib/pricing';
import type { FieldErrors } from '../../lib/validation';
import type { OrderAppProps, OrderCreated, OrderDish, OrderPackage } from './types';
import { useTurnstile } from '../useTurnstile';
import { MAX_QUANTITY, useCart } from './useCart';

const EMPTY_ORDER = 'Please add at least one dish or package to your order.';
const NETWORK_ERROR = 'We could not send your request. Please check your connection and try again.';
const SERVER_ERROR = 'Something went wrong on our side. Please try again in a moment.';

/** Error keys shown next to an input; every other key goes in the alert box above the button. */
const FIELD_IDS: Record<string, string> = {
	'customer.name': 'o-name',
	'customer.phone': 'o-phone',
	'customer.email': 'o-email',
	fulfilment: 'o-fulfilment',
	address: 'o-address',
	date: 'o-date',
	time: 'o-time',
	specialRequests: 'o-notes',
};

type Fields = { name: string; phone: string; email: string; address: string; date: string; time: string; specialRequests: string };
const EMPTY_FIELDS: Fields = { name: '', phone: '', email: '', address: '', date: '', time: '', specialRequests: '' };

const C = {
	h2: "margin:0 0 20px;font-family:'Playfair Display',serif;font-weight:800;font-size:clamp(30px,3vw,40px)",
	label: 'font-weight:700;font-size:15px',
	input: 'min-height:50px;padding:0 14px;border-radius:12px;border:1.5px solid #B89A72;background:#FFFFFF;font-size:16px;color:#2E1C14;box-sizing:border-box',
	fieldError: 'margin:0;color:#8A1F1A;font-weight:700;font-size:14.5px',
	roundBtn: 'width:48px;height:48px;border-radius:50%;display:flex;align-items:center;justify-content:center;padding:0',
	smallBtn: 'width:44px;height:44px;border-radius:50%;border:1.5px solid #2E1C14;background:#FFFFFF;color:#2E1C14;display:flex;align-items:center;justify-content:center;padding:0',
	pkgBtn: 'min-height:48px;padding:0 14px;border-radius:999px;border:0;background:#F7C766;color:#2E1C14;font-weight:700;font-size:15px',
};

const Minus = ({ size = 18 }: { size?: number }) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
		<path d="M5 12h14"></path>
	</svg>
);
const Plus = ({ size = 18 }: { size?: number }) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
		<path d="M12 5v14M5 12h14"></path>
	</svg>
);

const lineDetail = (l: Pick<PricedLine, 'quantity' | 'unitPriceCents'>) => `${l.quantity} × ${formatNzd(l.unitPriceCents)}`;

/** The Build Your Own Order island (spec §6). */
export default function OrderApp(props: OrderAppProps) {
	if (props.settings.ordersPaused) {
		return (
			<div class="gbo-app">
				{props.children}
				<section aria-label="Online orders paused" style="max-width:1320px;margin:0 auto;padding:0 clamp(16px,4vw,48px) 110px">
					<p style="margin:0;max-width:760px;padding:22px 26px;border-radius:20px;background:#FBE9CF;font-size:18px;line-height:1.6;font-weight:700">
						{props.settings.ordersPausedMessage}
					</p>
				</section>
			</div>
		);
	}
	return <OrderForm {...props} />;
}

function OrderForm({ catalog, settings, packagesNote, turnstileSiteKey, minDate, children }: OrderAppProps) {
	const cartState = useCart(catalog);
	const { cart, notices } = cartState;
	const [fulfilment, setFulfilment] = useState<'collection' | 'delivery'>('collection');
	const [fields, setFields] = useState<Fields>(EMPTY_FIELDS);
	const [errors, setErrors] = useState<FieldErrors>({});
	const [message, setMessage] = useState<string | null>(null);
	const [sending, setSending] = useState(false);
	const [done, setDone] = useState<(OrderCreated & { name: string }) | null>(null);

	// Refs, not state: two quick taps both run before Preact re-renders.
	const inFlight = useRef(false);
	// The id belongs to one exact request: a retry of the same order keeps it
	// (so the server returns the order it may already have saved), and any
	// change to the order gets a new one.
	const requestId = useRef<{ id: string; content: string } | null>(null);
	const turnstile = useTurnstile(turnstileSiteKey, done === null);
	const doneHeading = useRef<HTMLHeadingElement>(null);

	useEffect(() => {
		if (done) doneHeading.current?.focus();
	}, [done]);

	const summaryLines = cart.flatMap((line) => {
		const priced = priceCart([line], catalog);
		return priced.ok ? priced.lines : [];
	});
	const subtotalCents = summaryLines.reduce((sum, l) => sum + l.lineTotalCents, 0);

	const setField = (key: keyof Fields) => (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) =>
		setFields((f) => ({ ...f, [key]: e.currentTarget.value }));

	async function submit() {
		if (inFlight.current) return;
		setErrors({});
		setMessage(null);
		if (cart.length === 0) return setErrors({ lines: EMPTY_ORDER });
		if (!turnstile.token.current) return setErrors({ turnstile: TURNSTILE_ERROR });

		inFlight.current = true;
		setSending(true);
		const request = {
			lines: cart,
			customer: { name: fields.name, phone: fields.phone, email: fields.email },
			fulfilment,
			...(fulfilment === 'delivery' ? { address: fields.address } : {}),
			date: fields.date,
			time: fields.time,
			specialRequests: fields.specialRequests,
		};
		const content = JSON.stringify(request);
		if (requestId.current?.content !== content) requestId.current = { id: crypto.randomUUID(), content };
		const body = { clientRequestId: requestId.current.id, ...request, turnstileToken: turnstile.token.current };
		try {
			const res = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
			const data: unknown = await res.json().catch(() => null);
			if (res.status === 201 && data) {
				requestId.current = null;
				cartState.clear();
				setDone({ ...(data as OrderCreated), name: fields.name.trim() });
				return;
			}
			turnstile.renew();
			const errs = (data as { errors?: FieldErrors } | null)?.errors;
			if (res.status === 400 && errs) setErrors(Object.keys(errs).length > 0 ? errs : { _form: SERVER_ERROR });
			else setMessage((data as { message?: string } | null)?.message ?? SERVER_ERROR);
		} catch {
			turnstile.renew();
			setMessage(NETWORK_ERROR);
		} finally {
			inFlight.current = false;
			setSending(false);
		}
	}

	function startAgain() {
		setDone(null);
		setFields(EMPTY_FIELDS);
		setFulfilment('collection');
		setErrors({});
		setMessage(null);
	}

	if (done) return <Confirmation done={done} headingRef={doneHeading} onAgain={startAgain} />;

	const generalErrors = Object.entries(errors)
		.filter(([key]) => !(key in FIELD_IDS))
		.map(([key, text]) => {
			const m = /^lines\.(\d+)/.exec(key);
			const line = m ? summaryLines[Number(m[1])] : undefined;
			return line && !text.includes(line.name) ? `${line.name}: ${text}` : text;
		});
	const alerts = [...new Set([...(message ? [message] : []), ...generalErrors])];

	const fieldProps = (key: string) =>
		errors[key] ? { 'aria-invalid': 'true' as const, 'aria-describedby': `err-${FIELD_IDS[key]}` } : {};
	const fieldError = (key: string) =>
		errors[key] ? (
			<p id={`err-${FIELD_IDS[key]}`} style={C.fieldError}>
				{errors[key]}
			</p>
		) : null;

	return (
		<div class="gbo-app">
			{children}
			<div style="max-width:1320px;margin:0 auto;padding:0 clamp(16px,4vw,48px);display:flex;flex-wrap:wrap;gap:40px">
				<div style="flex:999 1 620px;min-width:0">
					{notices.length > 0 && (
						<div role="status" style="margin:0 0 24px;padding:14px 16px;border-radius:14px;background:#FFFFFF;border:2px solid #E3961B;font-size:15.5px;line-height:1.55">
							{notices.map((n) => (
								<p key={n} style="margin:0">
									{n}
								</p>
							))}
						</div>
					)}
					<section aria-labelledby="dishes-h">
						<h2 id="dishes-h" style={C.h2}>
							Dishes
						</h2>
						<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:18px">
							{catalog.items.map((item) => (
								<DishCard key={item.id} item={item} quantity={cartState.itemQuantity(item.id)} setQuantity={(q) => cartState.setItemQuantity(item.id, q)} />
							))}
						</div>
					</section>

					{catalog.packages.length > 0 && (
						<section aria-labelledby="packs-h" style="margin-top:56px">
							<h2 id="packs-h" style={C.h2.replace('0 0 20px', '0 0 8px')}>
								Family meal packages
							</h2>
							{packagesNote && <p style="margin:0 0 20px;font-size:15.5px;line-height:1.6;color:#5E4A3C">{packagesNote}</p>}
							<div style="display:flex;flex-direction:column;gap:12px">
								{catalog.packages.map((pkg) => (
									<PackageRow key={pkg.id} pkg={pkg} onAdd={(size) => cartState.addPackage(pkg.id, size)} />
								))}
							</div>
						</section>
					)}
				</div>

				<aside aria-labelledby="sum-h" style="flex:1 1 360px;min-width:0">
					<div style="position:sticky;top:16px;background:#FFFFFF;border-radius:26px;padding:24px;box-shadow:0 20px 50px rgba(90,50,15,.14)">
						<h2 id="sum-h" tabIndex={-1} style="margin:0 0 14px;font-family:'Playfair Display',serif;font-weight:800;font-size:28px">
							Your order
						</h2>
						<div aria-live="polite">
							{summaryLines.length === 0 && (
								<p style="margin:0;padding:18px;border-radius:16px;background:#FBE9CF;font-size:15.5px;line-height:1.6;color:#5E4A3C">
									Your order is empty. Add dishes or a family package.
								</p>
							)}
							{summaryLines.map((line, i) => (
								<SummaryLine key={`${line.kind}-${line.refId}-${line.size}`} line={line} onChange={(delta) => cartState.changeLine(i, delta)} />
							))}
						</div>
						<div style="display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding-top:16px">
							<span style="font-weight:700;font-size:17px">Subtotal</span>
							<span id="sum-total" style="font-family:'Playfair Display',serif;font-weight:800;font-size:32px">
								{formatNzd(subtotalCents)}
							</span>
						</div>
						<p style="margin:10px 0 0;font-size:14px;line-height:1.55;color:#6E5646">
							Minimum order {formatNzd(settings.minOrderCents)}. Delivery charges, if any, are confirmed before payment.
						</p>
						<a
							href="#details-o"
							style="margin-top:18px;display:flex;align-items:center;justify-content:center;gap:10px;min-height:52px;border-radius:999px;background:#B3302A;color:#FFF5E6;text-decoration:none;font-weight:700;font-size:16px"
						>
							Continue to your details
							<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
								<path d="M12 5v14M6 13l6 6 6-6"></path>
							</svg>
						</a>
					</div>
				</aside>
			</div>

			<section id="details-o" aria-labelledby="details-h" style="max-width:1320px;margin:0 auto;padding:72px clamp(16px,4vw,48px) 110px">
				<form
					noValidate
					onSubmit={(e) => {
						e.preventDefault();
						void submit();
					}}
					style="max-width:880px;background:#FBE9CF;border-radius:30px;padding:clamp(22px,4vw,48px)"
				>
					<h2 id="details-h" style={C.h2.replace('0 0 20px', '0 0 6px')}>
						Your details
					</h2>
					<p style="margin:0 0 26px;font-size:15.5px;line-height:1.6;color:#5E4A3C">
						Please order at least {settings.noticeHours} hours ahead. We will contact you to confirm.
					</p>
					<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:18px">
						<div style="display:flex;flex-direction:column;gap:6px">
							<label for="o-name" style={C.label}>
								Name
							</label>
							<input id="o-name" type="text" autocomplete="name" maxLength={80} value={fields.name} onInput={setField('name')} style={C.input} {...fieldProps('customer.name')} />
							{fieldError('customer.name')}
						</div>
						<div style="display:flex;flex-direction:column;gap:6px">
							<label for="o-phone" style={C.label}>
								Phone
							</label>
							<input id="o-phone" type="tel" autocomplete="tel" maxLength={20} value={fields.phone} onInput={setField('phone')} style={C.input} {...fieldProps('customer.phone')} />
							{fieldError('customer.phone')}
						</div>
						<div style="display:flex;flex-direction:column;gap:6px">
							<label for="o-email" style={C.label}>
								Email
							</label>
							<input id="o-email" type="email" autocomplete="email" maxLength={254} value={fields.email} onInput={setField('email')} style={C.input} {...fieldProps('customer.email')} />
							{fieldError('customer.email')}
						</div>
					</div>

					<fieldset id="o-fulfilment" style="margin:26px 0 0;padding:0;border:0">
						<legend style="font-weight:700;font-size:15px;margin-bottom:10px">Collection or delivery</legend>
						<div style="display:flex;flex-wrap:wrap;gap:10px">
							{(['collection', 'delivery'] as const).map((how) => {
								const on = fulfilment === how;
								return (
									<button
										key={how}
										type="button"
										aria-pressed={on}
										onClick={() => setFulfilment(how)}
										style={`min-height:50px;padding:0 24px;border-radius:999px;border:2px solid #2E1C14;background:${on ? '#2E1C14' : 'transparent'};color:${on ? '#FFF5E6' : '#2E1C14'};font-weight:700;font-size:16px`}
									>
										{how === 'collection' ? 'Collection' : 'Delivery'}
									</button>
								);
							})}
						</div>
						{fieldError('fulfilment')}
						{fulfilment === 'collection' && settings.collectionText && (
							<p style="margin:12px 0 0;font-size:15px;line-height:1.55;color:#5E4A3C">{settings.collectionText}</p>
						)}
					</fieldset>

					<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:18px;margin-top:22px">
						<div style="display:flex;flex-direction:column;gap:6px">
							<label for="o-date" style={C.label}>
								Preferred date
							</label>
							<input id="o-date" type="date" min={minDate} value={fields.date} onInput={setField('date')} style={C.input} {...fieldProps('date')} />
							{fieldError('date')}
						</div>
						<div style="display:flex;flex-direction:column;gap:6px">
							<label for="o-time" style={C.label}>
								Preferred time
							</label>
							<input id="o-time" type="time" value={fields.time} onInput={setField('time')} style={C.input} {...fieldProps('time')} />
							{fieldError('time')}
						</div>
					</div>

					{fulfilment === 'delivery' && (
						<>
							<div style="display:flex;flex-direction:column;gap:6px;margin-top:18px">
								<label for="o-address" style={C.label}>
									Delivery address
								</label>
								<input id="o-address" type="text" autocomplete="street-address" maxLength={200} value={fields.address} onInput={setField('address')} style={C.input} {...fieldProps('address')} />
								{fieldError('address')}
							</div>
							{settings.deliveryText && (
								<p style="margin:12px 0 0;padding:14px 16px;border-radius:14px;background:#FFF5E6;font-size:15px;line-height:1.55">{settings.deliveryText}</p>
							)}
						</>
					)}

					<div style="display:flex;flex-direction:column;gap:6px;margin-top:18px">
						<label for="o-notes" style={C.label}>
							Special requests
						</label>
						<textarea
							id="o-notes"
							rows={4}
							maxLength={1000}
							value={fields.specialRequests}
							onInput={setField('specialRequests')}
							style="padding:12px 14px;border-radius:12px;border:1.5px solid #B89A72;background:#FFFFFF;font-size:16px;line-height:1.5;color:#2E1C14;resize:vertical;box-sizing:border-box"
							{...fieldProps('specialRequests')}
						></textarea>
						{fieldError('specialRequests')}
					</div>

					<div ref={turnstile.box} style="margin-top:22px;min-height:65px"></div>

					<div aria-live="assertive">
						{alerts.length > 0 && (
							<div role="alert" style="margin:20px 0 0;padding:14px 16px;border-radius:14px;background:#FFFFFF;border:2px solid #B3302A;color:#8A1F1A;font-weight:700;font-size:15.5px">
								{alerts.map((a) => (
									<p key={a} style="margin:0">
										{a}
									</p>
								))}
							</div>
						)}
					</div>

					<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px 24px;margin-top:26px">
						<p style="margin:0;font-size:17px">
							<span style="color:#5E4A3C">Subtotal</span> <strong style="font-family:'Playfair Display',serif;font-size:26px">{formatNzd(subtotalCents)}</strong>
						</p>
						<button type="submit" aria-busy={sending} style="min-height:56px;padding:0 36px;border-radius:999px;border:0;background:#B3302A;color:#FFF5E6;font-weight:700;font-size:18px">
							Request order
						</button>
					</div>
					<p style="margin:14px 0 0;font-size:14px;line-height:1.55;color:#6E5646">
						Sending a request does not confirm or charge your order. We confirm availability and the final price, then send payment instructions.
					</p>
					<p style="margin:8px 0 0;font-size:14px;line-height:1.55;color:#6E5646">
						{PRIVACY_NOTE}{' '}
						<a href="/privacy" style="color:#8A1F1A;font-weight:700">
							Privacy
						</a>
					</p>
				</form>
			</section>

			<div class="gbo-bar">
				<span>
					<span style="display:block;font-size:13px;color:#E8D4B6">Subtotal</span>
					<strong style="font-family:'Playfair Display',serif;font-size:24px">{formatNzd(subtotalCents)}</strong>
				</span>
				<a href="#sum-h" style="display:inline-flex;align-items:center;min-height:48px;padding:0 22px;border-radius:999px;background:#F7C766;color:#2E1C14;text-decoration:none;font-weight:700">
					Review order
				</a>
			</div>
		</div>
	);
}

function DishCard({ item, quantity, setQuantity }: { item: OrderDish; quantity: number; setQuantity: (q: number) => void }) {
	const unit = item.unitLabel === 'portion' ? 'per portion' : item.unitLabel;
	const soldOut = !item.isAvailable;
	return (
		<article class={`gbo-card${soldOut ? ' gbo-soldout' : ''}`} style="background:#FFFFFF;border-radius:22px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 10px 30px rgba(90,50,15,.1)">
			<div class="gbh-zoom" style="height:170px">
				{item.photoUrl ? <img src={item.photoUrl} alt={item.name} width={440} height={340} loading="lazy" decoding="async" /> : <div class="gbh-photo-empty" aria-hidden="true"></div>}
				{item.category !== 'sweet' && !soldOut && (
					<div class="gbh-steam" aria-hidden="true">
						{[
							[26, 22, 0],
							[42, -16, 1.1],
							[58, 26, 2.3],
							[74, -12, 3.4],
						].map(([left, sx, delay]) => (
							<span key={left} style={`left:${left}%;--sx:${sx}px;animation-delay:${delay}s`}></span>
						))}
					</div>
				)}
			</div>
			<div style="padding:18px 18px 20px;display:flex;flex-direction:column;gap:8px;flex:1">
				<div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px">
					<h3 style="margin:0;font-family:'Playfair Display',serif;font-weight:800;font-size:21px;line-height:1.15">{item.name}</h3>
					<span style="font-family:'Playfair Display',serif;font-weight:800;font-size:21px;white-space:nowrap">{formatNzd(item.priceCents)}</span>
				</div>
				<p style="margin:0;font-size:13.5px;font-weight:700;color:#6E5646">{item.subtitle ? `${item.subtitle} · ${unit}` : unit}</p>
				{soldOut && <span class="gbh-soldout">Sold out</span>}
				<p style="margin:0;font-size:14.5px;line-height:1.55">{item.shortDescription}</p>
				<div style="margin-top:auto;padding-top:10px;display:flex;align-items:center;justify-content:space-between;gap:10px">
					<button
						type="button"
						aria-label={`One less ${item.name}`}
						disabled={quantity === 0}
						onClick={() => setQuantity(quantity - 1)}
						style={`${C.roundBtn};border:2px solid #2E1C14;background:#FFF5E6;color:#2E1C14`}
					>
						<Minus />
					</button>
					<span aria-live="polite" aria-label={`${item.name} quantity`} style="font-weight:700;font-size:22px;min-width:44px;text-align:center">
						{quantity}
					</span>
					<button
						type="button"
						aria-label={`One more ${item.name}`}
						disabled={soldOut || quantity >= MAX_QUANTITY}
						onClick={() => setQuantity(quantity + 1)}
						style={`${C.roundBtn};border:2px solid #B3302A;background:#B3302A;color:#FFF5E6`}
					>
						<Plus />
					</button>
				</div>
			</div>
		</article>
	);
}

function PackageRow({ pkg, onAdd }: { pkg: OrderPackage; onAdd: (size: 3 | 5) => void }) {
	return (
		<div style="background:#2E1C14;color:#FFF5E6;border-radius:20px;padding:18px 20px;display:flex;flex-wrap:wrap;align-items:center;gap:14px 20px">
			<div style="flex:1 1 260px;min-width:0">
				<h3 style="margin:0;font-family:'Playfair Display',serif;font-weight:800;font-size:21px">{pkg.name}</h3>
				<p style="margin:4px 0 0;font-size:14.5px;color:#E8D4B6">{pkg.contents}</p>
			</div>
			<div style="display:flex;flex-wrap:wrap;gap:10px">
				<button type="button" onClick={() => onAdd(3)} style={C.pkgBtn}>
					Add for 3 · {formatNzd(pkg.priceFor3Cents)}
				</button>
				<button type="button" onClick={() => onAdd(5)} style={C.pkgBtn}>
					Add for 5 · {formatNzd(pkg.priceFor5Cents)}
				</button>
			</div>
		</div>
	);
}

function SummaryLine({ line, onChange }: { line: PricedLine; onChange: (delta: number) => void }) {
	return (
		<div style="display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid #F1E2CB">
			<div style="flex:1 1 auto;min-width:0">
				<p style="margin:0;font-weight:700;font-size:15.5px;line-height:1.35">{line.name}</p>
				<p style="margin:2px 0 0;font-size:14px;color:#6E5646">{lineDetail(line)}</p>
			</div>
			<div style="display:flex;align-items:center;gap:6px">
				<button type="button" aria-label={`One less ${line.name}`} onClick={() => onChange(-1)} style={C.smallBtn}>
					<Minus size={16} />
				</button>
				<button type="button" aria-label={`One more ${line.name}`} disabled={line.quantity >= MAX_QUANTITY} onClick={() => onChange(1)} style={C.smallBtn}>
					<Plus size={16} />
				</button>
			</div>
			<span style="flex:none;font-weight:700;font-size:16px;min-width:52px;text-align:right">{formatNzd(line.lineTotalCents)}</span>
		</div>
	);
}

function Confirmation({ done, headingRef, onAgain }: { done: OrderCreated & { name: string }; headingRef: RefObject<HTMLHeadingElement | null>; onAgain: () => void }) {
	return (
		<section aria-labelledby="done-h" style="max-width:860px;margin:0 auto;padding:56px clamp(16px,4vw,48px) 110px">
			<div style="background:#FFFFFF;border-radius:30px;padding:clamp(26px,4vw,52px);box-shadow:0 24px 60px rgba(90,50,15,.14)">
				<svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
					<circle cx="32" cy="32" r="30" fill="#D8EFE5"></circle>
					<path d="M20 33 L28 41 L45 24" fill="none" stroke="#1B5A47" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></path>
				</svg>
				<h1 id="done-h" ref={headingRef} tabIndex={-1} style="margin:20px 0 12px;font-family:'Playfair Display',serif;font-weight:800;font-size:clamp(34px,4vw,50px);line-height:1.05">
					{done.name ? `Thank you, ${done.name}. We have received your order request.` : 'Thank you. We have received your order request.'}
				</h1>
				<p style="margin:0 0 14px;font-size:18px;line-height:1.7">
					Your request number is <strong>{done.number}</strong>.
				</p>
				<p style="margin:0 0 14px;font-size:18px;line-height:1.7">{ORDER_NOT_CONFIRMED_INTRO}</p>
				<p style="margin:0 0 28px;font-size:18px;line-height:1.7;font-weight:700">{ORDER_COOK_AFTER_PAYMENT}</p>
				<div style="border-top:1px solid #EAD3AE;padding-top:20px">
					<h2 style="margin:0 0 12px;font-family:'Playfair Display',serif;font-weight:800;font-size:24px">Your request</h2>
					{done.lines.map((line) => (
						<div key={`${line.kind}-${line.refId}-${line.size}`} style="display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-bottom:1px solid #F1E2CB;font-size:16px">
							<span>
								<strong>{line.name}</strong>
								<br />
								<span style="color:#6E5646">{lineDetail(line)}</span>
							</span>
							<span style="font-weight:700;white-space:nowrap">{formatNzd(line.lineTotalCents)}</span>
						</div>
					))}
					<div style="display:flex;justify-content:space-between;gap:16px;padding:14px 0 0;font-size:18px;font-weight:700">
						<span>Subtotal</span>
						<span>{formatNzd(done.subtotalCents)}</span>
					</div>
					<p style="margin:16px 0 0;font-size:16px;color:#5E4A3C">{describeFulfilment(done.fulfilment, done.date, done.time)}</p>
				</div>
				<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:30px">
					<a href="/" style="display:inline-flex;align-items:center;min-height:52px;padding:0 26px;border-radius:999px;background:#B3302A;color:#FFF5E6;text-decoration:none;font-weight:700">
						Back to home
					</a>
					<button type="button" onClick={onAgain} style="min-height:52px;padding:0 26px;border-radius:999px;border:2px solid #2E1C14;background:transparent;color:#2E1C14;font-weight:700;font-size:16px">
						Start a new request
					</button>
				</div>
			</div>
		</section>
	);
}

