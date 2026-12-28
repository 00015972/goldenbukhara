import { z } from 'zod';
import { getDb } from '../../db/client';
import type { PricedLine } from '../../lib/pricing';
import { priceCart } from '../../lib/pricing';
import { TURNSTILE_ERROR } from '../../lib/orderCopy';
import { checkMinimum, checkNotice } from '../../lib/rules';
import { orderRequestSchema, zodToFieldErrors, type FieldErrors } from '../../lib/validation';
import type { EmailSender } from '../notify/email';
import { getCatalog } from '../repos/catalog';
import { getOrderByClientRequestId, insertOrder, type OrderWithLines } from '../repos/orders';
import type { Settings } from '../repos/settings';
import { hashIp } from '../security/ipHash';
import { allowRequest, underLimit } from '../security/rateLimit';
import { sendOrderAlerts } from './alerts';

export type Deps = {
	db: D1Database;
	settings: Settings;
	now: Date;
	ip: string;
	env: Pick<Cloudflare.Env, 'SITE_URL' | 'IP_HASH_SALT'>;
	verify: (token: string) => Promise<boolean>;
	waitUntil: (p: Promise<unknown>) => void;
	email: EmailSender;
	telegram: (text: string) => Promise<void>;
};

export type OrderCreated = {
	number: string;
	lines: PricedLine[];
	subtotalCents: number;
	fulfilment: 'collection' | 'delivery';
	date: string;
	time: string | null;
};

export type CreateOrderResult =
	| { status: 201; body: OrderCreated }
	| { status: 400; body: { errors: FieldErrors } }
	| { status: 409 | 429; body: { message: string } };

/** Order requests allowed per IP hash per hour (spec §7.2). */
export const ORDER_RATE_LIMIT = 5;
export { TURNSTILE_ERROR };
export const RATE_LIMIT_MESSAGE = 'Too many order requests from your connection. Please try again in an hour, or contact us directly.';

const lineShape = orderRequestSchema.shape.lines;
const looseRequest = z.object({ clientRequestId: z.string().optional(), turnstileToken: z.string().optional() }).loose();

function created(order: OrderWithLines): { status: 201; body: OrderCreated } {
	return {
		status: 201,
		body: {
			number: order.number,
			lines: order.lines.map((l) => ({
				kind: l.kind,
				refId: l.refId,
				size: l.size === 3 || l.size === 5 ? l.size : null,
				name: l.nameSnapshot,
				unitPriceCents: l.unitPriceCents,
				quantity: l.quantity,
				lineTotalCents: l.lineTotalCents,
			})),
			subtotalCents: order.subtotalCents,
			fulfilment: order.fulfilment,
			date: order.preferredDate,
			time: order.preferredTime,
		},
	};
}

/**
 * The order request use case, checked in the spec §7 order. A request whose
 * clientRequestId was already stored returns that order again (a double tap
 * or a retry after a timeout), before Turnstile, because a Turnstile token
 * can only be verified once.
 */
export async function createOrderRequest(input: unknown, deps: Deps): Promise<CreateOrderResult> {
	const db = getDb({ DB: deps.db });
	const loose = looseRequest.safeParse(input);
	const raw = loose.success ? loose.data : {};

	if (raw.clientRequestId) {
		const existing = await getOrderByClientRequestId(db, raw.clientRequestId);
		if (existing) return created(existing);
	}

	// 1. Turnstile
	if (!raw.turnstileToken || !(await deps.verify(raw.turnstileToken))) {
		return { status: 400, body: { errors: { turnstile: TURNSTILE_ERROR } } };
	}

	// 2. Rate limit. Only requests that pass every check are counted (just
	// before saving), so a customer fixing a typo does not use up the limit.
	const ipHash = await hashIp(deps.ip, deps.env.IP_HASH_SALT);
	const rateLimited: CreateOrderResult = { status: 429, body: { message: RATE_LIMIT_MESSAGE } };
	if (!(await underLimit(deps.db, 'order', ipHash, ORDER_RATE_LIMIT, 3600, deps.now))) return rateLimited;

	// 3. Orders paused
	if (deps.settings.ordersPaused) {
		return { status: 409, body: { message: deps.settings.ordersPausedMessage } };
	}

	// 4–10. Field checks. Every problem found is reported at once, keyed by field.
	const parsed = orderRequestSchema.safeParse(input);
	const errors: FieldErrors = parsed.success ? {} : zodToFieldErrors(parsed.error);

	const rawLines = (input as { lines?: unknown } | null)?.lines;
	const lines = lineShape.safeParse(rawLines);
	let priced: Extract<ReturnType<typeof priceCart>, { ok: true }> | null = null;
	if (lines.success) {
		const result = priceCart(lines.data, await getCatalog(db));
		if (result.ok) priced = result;
		else Object.assign(errors, result.errors);
	}
	if (priced) {
		const minimum = checkMinimum(priced.subtotalCents, priced.containsPackage, deps.settings);
		if (minimum) errors.lines ??= minimum;
	}
	if (parsed.success) {
		const notice = checkNotice(parsed.data.date, parsed.data.time ?? null, deps.now, deps.settings.noticeHours);
		if (notice) errors.date ??= notice;
	}

	if (!parsed.success || !priced || Object.keys(errors).length > 0) {
		return { status: 400, body: { errors } };
	}

	if (!(await allowRequest(deps.db, 'order', ipHash, ORDER_RATE_LIMIT, 3600, deps.now))) return rateLimited;

	const req = parsed.data;
	const saved = await insertOrder(
		db,
		{
			clientRequestId: req.clientRequestId,
			status: 'new',
			customerName: req.customer.name,
			customerPhone: req.customer.phone,
			customerEmail: req.customer.email,
			fulfilment: req.fulfilment,
			deliveryAddress: req.fulfilment === 'delivery' ? (req.address ?? null) : null,
			preferredDate: req.date,
			preferredTime: req.time ?? null,
			specialRequests: req.specialRequests.trim() || null,
			subtotalCents: priced.subtotalCents,
			containsPackage: priced.containsPackage,
			ownerNotes: null,
			telegramSentAt: null,
			customerEmailSentAt: null,
			alertError: null,
			ipHash,
		},
		priced.lines,
	);

	if (saved.created) deps.waitUntil(sendOrderAlerts(saved.id, deps));

	const order = await getOrderByClientRequestId(db, req.clientRequestId);
	if (!order) throw new Error(`Order ${saved.number} was not found after saving`);
	return created(order);
}
