import type { Db } from '../../db/client';
import { nextStatuses, ORDER_STATUSES, type OrderStatus } from '../../lib/rules';
import { countOrdersOlderThan, deleteOrdersOlderThan, setOrderNotes, setOrderStatus, type OrderWithLines } from '../repos/orders';

export type OrderActionDeps = { db: Db; resendAlerts: (orderId: number) => Promise<void> };

export type OrderActionResult =
	| { kind: 'saved'; key: 'status' | 'notes' | 'alert' }
	| { kind: 'confirm-cancel' }
	| { kind: 'error'; message: string };

export const NOTES_MAX = 2000;

/** Messages shown after a saved action (`?saved=<key>`). */
export const SAVED_MESSAGE: Record<string, string> = {
	status: 'Status changed.',
	notes: 'Notes saved.',
	alert: 'Alerts sent again. Check the alert status below.',
};

const isStatus = (v: unknown): v is OrderStatus => typeof v === 'string' && (ORDER_STATUSES as string[]).includes(v);

/**
 * The order page's form actions (`_action`): `status`, `notes` and `resend-alert`.
 * Only the next statuses allowed from the current one are accepted, and
 * cancelling needs a second confirmed POST.
 */
export async function applyOrderAction(order: OrderWithLines, form: FormData, deps: OrderActionDeps): Promise<OrderActionResult> {
	switch (form.get('_action')) {
		case 'status': {
			const target = form.get('status');
			if (!isStatus(target) || !nextStatuses(order.status as OrderStatus).includes(target)) {
				return { kind: 'error', message: 'That status change is not allowed for this order.' };
			}
			if (target === 'cancelled' && form.get('confirm') !== 'yes') return { kind: 'confirm-cancel' };
			await setOrderStatus(deps.db, order.id, target);
			return { kind: 'saved', key: 'status' };
		}
		case 'notes': {
			const notes = String(form.get('notes') ?? '').trim();
			if (notes.length > NOTES_MAX) return { kind: 'error', message: `Notes can be up to ${NOTES_MAX.toLocaleString('en-NZ')} characters.` };
			await setOrderNotes(deps.db, order.id, notes || null);
			return { kind: 'saved', key: 'notes' };
		}
		case 'resend-alert':
			await deps.resendAlerts(order.id);
			return { kind: 'saved', key: 'alert' };
		default:
			return { kind: 'error', message: 'Unknown action.' };
	}
}

/** The date 24 months before `now` (UTC), as `YYYY-MM-DD`. */
function cutoff(now: Date): string {
	const d = new Date(now);
	d.setUTCMonth(d.getUTCMonth() - 24);
	return d.toISOString().slice(0, 10);
}

/** Deletes orders created more than 24 months ago; without `confirmed` it only counts them. */
export async function deleteOldOrders(
	db: Db,
	now: Date,
	confirmed: boolean,
): Promise<{ kind: 'confirm'; count: number; before: string } | { kind: 'deleted'; count: number }> {
	const before = cutoff(now);
	if (!confirmed) return { kind: 'confirm', count: await countOrdersOlderThan(db, before), before };
	return { kind: 'deleted', count: await deleteOrdersOlderThan(db, before) };
}
