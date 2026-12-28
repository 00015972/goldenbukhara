import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** UTC ISO timestamp, e.g. 2027-01-08T00:00:00.000Z. */
const nowIso = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

const timestamps = {
	createdAt: text('created_at').notNull().default(nowIso),
	updatedAt: text('updated_at').notNull().default(nowIso),
};

const bool = (name: string) => integer(name, { mode: 'boolean' });

export const menuItems = sqliteTable('menu_items', {
	id: integer('id').primaryKey(),
	slug: text('slug').notNull().unique(),
	name: text('name').notNull(),
	subtitle: text('subtitle'),
	description: text('description').notNull(),
	shortDescription: text('short_description').notNull(),
	priceCents: integer('price_cents').notNull(),
	unitLabel: text('unit_label').notNull(),
	category: text('category', { enum: ['main', 'samsa', 'sweet'] }).notNull(),
	isVegetarian: bool('is_vegetarian').notNull().default(false),
	allergens: text('allergens'),
	photoKey: text('photo_key'),
	isAvailable: bool('is_available').notNull().default(true),
	isVisible: bool('is_visible').notNull().default(true),
	sortOrder: integer('sort_order').notNull().default(0),
	...timestamps,
});

export const packages = sqliteTable('packages', {
	id: integer('id').primaryKey(),
	slug: text('slug').notNull().unique(),
	name: text('name').notNull(),
	contents: text('contents').notNull(),
	priceFor3Cents: integer('price_for_3_cents').notNull(),
	priceFor5Cents: integer('price_for_5_cents').notNull(),
	photoKey: text('photo_key'),
	isVisible: bool('is_visible').notNull().default(true),
	sortOrder: integer('sort_order').notNull().default(0),
	...timestamps,
});

export const orders = sqliteTable(
	'orders',
	{
		// AUTOINCREMENT: ids (and so GB-#### numbers) are never reused after deletions.
		id: integer('id').primaryKey({ autoIncrement: true }),
		number: text('number').notNull().unique(),
		clientRequestId: text('client_request_id').notNull().unique(),
		status: text('status', { enum: ['new', 'confirmed', 'paid', 'completed', 'cancelled'] })
			.notNull()
			.default('new'),
		customerName: text('customer_name').notNull(),
		customerPhone: text('customer_phone').notNull(),
		customerEmail: text('customer_email').notNull(),
		fulfilment: text('fulfilment', { enum: ['collection', 'delivery'] }).notNull(),
		deliveryAddress: text('delivery_address'),
		preferredDate: text('preferred_date').notNull(),
		preferredTime: text('preferred_time'),
		specialRequests: text('special_requests'),
		subtotalCents: integer('subtotal_cents').notNull(),
		containsPackage: bool('contains_package').notNull(),
		ownerNotes: text('owner_notes'),
		telegramSentAt: text('telegram_sent_at'),
		customerEmailSentAt: text('customer_email_sent_at'),
		alertError: text('alert_error'),
		ipHash: text('ip_hash').notNull(),
		...timestamps,
	},
	(t) => [index('orders_status_idx').on(t.status), index('orders_preferred_date_idx').on(t.preferredDate)],
);

export const orderLines = sqliteTable(
	'order_lines',
	{
		id: integer('id').primaryKey(),
		orderId: integer('order_id')
			.notNull()
			.references(() => orders.id, { onDelete: 'cascade' }),
		kind: text('kind', { enum: ['item', 'package'] }).notNull(),
		refId: integer('ref_id').notNull(),
		size: integer('size'),
		nameSnapshot: text('name_snapshot').notNull(),
		unitPriceCents: integer('unit_price_cents').notNull(),
		quantity: integer('quantity').notNull(),
		lineTotalCents: integer('line_total_cents').notNull(),
		...timestamps,
	},
	(t) => [index('order_lines_order_id_idx').on(t.orderId)],
);

export const reviews = sqliteTable(
	'reviews',
	{
		id: integer('id').primaryKey(),
		authorName: text('author_name').notNull(),
		context: text('context'),
		body: text('body').notNull(),
		status: text('status', { enum: ['pending', 'approved', 'hidden'] })
			.notNull()
			.default('pending'),
		source: text('source', { enum: ['website', 'owner'] }).notNull(),
		consentToPublish: bool('consent_to_publish').notNull(),
		sortOrder: integer('sort_order').notNull().default(0),
		...timestamps,
	},
	(t) => [index('reviews_status_idx').on(t.status)],
);

export const settings = sqliteTable('settings', {
	id: integer('id').primaryKey(),
	key: text('key').notNull().unique(),
	value: text('value'),
	...timestamps,
});

export const pageBlocks = sqliteTable('page_blocks', {
	id: integer('id').primaryKey(),
	key: text('key').notNull().unique(),
	kind: text('kind', { enum: ['text', 'rich_text', 'image'] }).notNull(),
	value: text('value').notNull(),
	...timestamps,
});

export const adminUsers = sqliteTable('admin_users', {
	id: integer('id').primaryKey(),
	email: text('email').notNull().unique(),
	passwordHash: text('password_hash').notNull(),
	...timestamps,
});

export const sessions = sqliteTable(
	'sessions',
	{
		id: integer('id').primaryKey(),
		idHash: text('id_hash').notNull().unique(),
		userId: integer('user_id')
			.notNull()
			.references(() => adminUsers.id, { onDelete: 'cascade' }),
		expiresAt: text('expires_at').notNull(),
		createdAt: text('created_at').notNull().default(nowIso),
	},
	(t) => [index('sessions_user_id_idx').on(t.userId)],
);

export const passwordResets = sqliteTable('password_resets', {
	id: integer('id').primaryKey(),
	tokenHash: text('token_hash').notNull().unique(),
	userId: integer('user_id')
		.notNull()
		.references(() => adminUsers.id, { onDelete: 'cascade' }),
	expiresAt: text('expires_at').notNull(),
	usedAt: text('used_at'),
	createdAt: text('created_at').notNull().default(nowIso),
});

export const loginAttempts = sqliteTable(
	'login_attempts',
	{
		id: integer('id').primaryKey(),
		email: text('email').notNull(),
		ipHash: text('ip_hash').notNull(),
		at: text('at').notNull(),
		ok: bool('ok').notNull(),
	},
	(t) => [index('login_attempts_email_at_idx').on(t.email, t.at), index('login_attempts_ip_at_idx').on(t.ipHash, t.at)],
);

export const rateEvents = sqliteTable(
	'rate_events',
	{
		id: integer('id').primaryKey(),
		bucket: text('bucket').notNull(),
		ipHash: text('ip_hash').notNull(),
		at: text('at').notNull(),
	},
	(t) => [index('rate_events_bucket_ip_at_idx').on(t.bucket, t.ipHash, t.at)],
);
