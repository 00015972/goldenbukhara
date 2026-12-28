import type { OrderWithLines } from '../../src/server/repos/orders';

/** The spec §7 example: GB-0042, collection on Sun 10 Jan 2027 at 12:30, 2 × Beef Samsa and a Plov Feast for 5. */
export function exampleOrder(overrides: Partial<OrderWithLines> = {}): OrderWithLines {
	const stamp = '2027-01-07T00:00:00.000Z';
	return {
		id: 42,
		number: 'GB-0042',
		clientRequestId: '6f1c2b8e-4d3a-4f6b-9c1e-2a7d5e8f0b13',
		status: 'new',
		customerName: 'Aziza Karimova',
		customerPhone: '021 123 4567',
		customerEmail: 'aziza@example.com',
		fulfilment: 'collection',
		deliveryAddress: null,
		preferredDate: '2027-01-10',
		preferredTime: '12:30',
		specialRequests: 'Please add extra salad.',
		subtotalCents: 10900,
		containsPackage: true,
		ownerNotes: null,
		telegramSentAt: null,
		customerEmailSentAt: null,
		alertError: null,
		ipHash: 'hash',
		createdAt: stamp,
		updatedAt: stamp,
		lines: [
			{
				id: 1,
				orderId: 42,
				kind: 'item',
				refId: 3,
				size: null,
				nameSnapshot: 'Beef Samsa',
				unitPriceCents: 700,
				quantity: 2,
				lineTotalCents: 1400,
				createdAt: stamp,
				updatedAt: stamp,
			},
			{
				id: 2,
				orderId: 42,
				kind: 'package',
				refId: 1,
				size: 5,
				nameSnapshot: 'Bukharian Plov Feast, for 5',
				unitPriceCents: 9500,
				quantity: 1,
				lineTotalCents: 9500,
				createdAt: stamp,
				updatedAt: stamp,
			},
		],
		...overrides,
	};
}
