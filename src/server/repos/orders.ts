import { and, asc, count, desc, eq, gte, inArray, like, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { nowIso, type Db } from '../../db/client';
import { orderLines, orders } from '../../db/schema';
import type { PricedLine } from '../../lib/pricing';
import type { OrderStatus } from '../../lib/rules';

export type Order = typeof orders.$inferSelect;
export type OrderLine = typeof orderLines.$inferSelect;
export type OrderWithLines = Order & { lines: OrderLine[] };

/** The order columns a request sets: everything but id, number and timestamps. */
export type NewOrder = Omit<Order, 'id' | 'number' | 'createdAt' | 'updatedAt'>;

export type OrderSummary = Pick<
	Order,
	| 'id'
	| 'number'
	| 'status'
	| 'customerName'
	| 'fulfilment'
	| 'preferredDate'
	| 'preferredTime'
	| 'subtotalCents'
	| 'telegramSentAt'
	| 'customerEmailSentAt'
	| 'alertError'
	| 'createdAt'
>;

export type OrderFilter = { status?: OrderStatus; from?: string; to?: string; q?: string };

/**
 * Inserts an order and its lines in one D1 batch (a single transaction). The
 * GB-#### number comes from the order's own row id, so concurrent requests can
 * never share a number. A repeated `clientRequestId` returns the order it
 * already created, with `created: false`.
 */
export async function insertOrder(db: Db, order: NewOrder, lines: PricedLine[]): Promise<{ id: number; number: string; created: boolean }> {
	const cid = order.clientRequestId;
	const now = nowIso();
	const orderId = sql`(SELECT id FROM orders WHERE client_request_id = ${cid})`;

	const insertOrderRow = db.insert(orders).values({ ...order, number: `pending:${cid}`, createdAt: now, updatedAt: now });
	const setNumber = db
		.update(orders)
		.set({ number: sql`printf('GB-%04d', ${orders.id})` })
		.where(eq(orders.clientRequestId, cid));
	const insertLines = lines.map((l) =>
		db.insert(orderLines).values({
			orderId,
			kind: l.kind,
			refId: l.refId,
			size: l.size,
			nameSnapshot: l.name,
			unitPriceCents: l.unitPriceCents,
			quantity: l.quantity,
			lineTotalCents: l.lineTotalCents,
			createdAt: now,
			updatedAt: now,
		}),
	);

	let created = true;
	try {
		await db.batch([insertOrderRow, setNumber, ...insertLines]);
	} catch (e) {
		if (!errorText(e).includes('UNIQUE constraint failed: orders.client_request_id')) throw e;
		created = false;
	}

	const [row] = await db.select({ id: orders.id, number: orders.number }).from(orders).where(eq(orders.clientRequestId, cid));
	if (!row) throw new Error('Order was not saved');
	return { id: row.id, number: row.number, created };
}

/** The message of an error and of its causes (Drizzle wraps D1 errors). */
function errorText(e: unknown): string {
	const parts: string[] = [];
	for (let cur: unknown = e; cur instanceof Error && parts.length < 5; cur = cur.cause) parts.push(cur.message);
	return parts.length ? parts.join(' | ') : String(e);
}

async function withLines(db: Db, order: Order | undefined): Promise<OrderWithLines | null> {
	if (!order) return null;
	const lines = await db.select().from(orderLines).where(eq(orderLines.orderId, order.id)).orderBy(asc(orderLines.id));
	return { ...order, lines };
}

export async function getOrderByNumber(db: Db, number: string): Promise<OrderWithLines | null> {
	const [order] = await db.select().from(orders).where(eq(orders.number, number));
	return withLines(db, order);
}

export async function getOrderById(db: Db, id: number): Promise<OrderWithLines | null> {
	const [order] = await db.select().from(orders).where(eq(orders.id, id));
	return withLines(db, order);
}

export async function getOrderByClientRequestId(db: Db, clientRequestId: string): Promise<OrderWithLines | null> {
	const [order] = await db.select().from(orders).where(eq(orders.clientRequestId, clientRequestId));
	return withLines(db, order);
}

/** Newest first. `from`/`to` filter the preferred date; `q` matches number, name, phone or email. */
export async function listOrders(db: Db, f: OrderFilter = {}): Promise<OrderSummary[]> {
	const conditions: SQL[] = [];
	if (f.status) conditions.push(eq(orders.status, f.status));
	if (f.from) conditions.push(gte(orders.preferredDate, f.from));
	if (f.to) conditions.push(lte(orders.preferredDate, f.to));
	const q = f.q?.trim();
	if (q) {
		const pattern = `%${q.replace(/[%_]/g, '')}%`;
		const match = or(
			like(orders.number, pattern),
			like(orders.customerName, pattern),
			like(orders.customerPhone, pattern),
			like(orders.customerEmail, pattern),
		);
		if (match) conditions.push(match);
	}
	return db
		.select({
			id: orders.id,
			number: orders.number,
			status: orders.status,
			customerName: orders.customerName,
			fulfilment: orders.fulfilment,
			preferredDate: orders.preferredDate,
			preferredTime: orders.preferredTime,
			subtotalCents: orders.subtotalCents,
			telegramSentAt: orders.telegramSentAt,
			customerEmailSentAt: orders.customerEmailSentAt,
			alertError: orders.alertError,
			createdAt: orders.createdAt,
		})
		.from(orders)
		.where(and(...conditions))
		// New orders first, then the newest.
		.orderBy(desc(sql`${orders.status} = 'new'`), desc(orders.createdAt), desc(orders.id));
}

export async function setOrderStatus(db: Db, id: number, status: OrderStatus): Promise<void> {
	await db.update(orders).set({ status, updatedAt: nowIso() }).where(eq(orders.id, id));
}

export async function setOrderNotes(db: Db, id: number, notes: string | null): Promise<void> {
	await db.update(orders).set({ ownerNotes: notes || null, updatedAt: nowIso() }).where(eq(orders.id, id));
}

/** Records whether the Telegram alert or the customer email was sent. */
export async function markAlert(db: Db, id: number, field: 'telegram' | 'email', ok: boolean, error?: string): Promise<void> {
	const now = nowIso();
	if (ok) {
		const sent = field === 'telegram' ? { telegramSentAt: now } : { customerEmailSentAt: now };
		// The error of the alert just sent is out of date; the other alert's error still counts.
		const alertError = sql`CASE WHEN ${orders.alertError} LIKE ${`${field}: %`} THEN NULL ELSE ${orders.alertError} END`;
		await db.update(orders).set({ ...sent, alertError, updatedAt: now }).where(eq(orders.id, id));
		return;
	}
	await db
		.update(orders)
		.set({ alertError: `${field}: ${error ?? 'failed'}`.slice(0, 500), updatedAt: now })
		.where(eq(orders.id, id));
}

export async function countOrdersOlderThan(db: Db, isoDate: string): Promise<number> {
	const [row] = await db.select({ n: count() }).from(orders).where(lt(orders.createdAt, isoDate));
	return row?.n ?? 0;
}

/** Deletes orders created before `isoDate`, with their lines. Returns how many orders were deleted. */
export async function deleteOrdersOlderThan(db: Db, isoDate: string): Promise<number> {
	const old = db.select({ id: orders.id }).from(orders).where(lt(orders.createdAt, isoDate));
	const [, deleted] = await db.batch([
		db.delete(orderLines).where(inArray(orderLines.orderId, old)),
		db.delete(orders).where(lt(orders.createdAt, isoDate)).returning({ id: orders.id }),
	]);
	return deleted.length;
}

