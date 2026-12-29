// Initial content (spec §10). Names, prices, units and allergens come from the
// spec; descriptions and page texts are copied verbatim from design/round3.
// Photos are set later by scripts/upload-media.ts.

export type SeedMenuItem = {
	slug: string;
	name: string;
	subtitle: string | null;
	description: string;
	shortDescription: string;
	priceCents: number;
	unitLabel: 'portion' | 'each';
	category: 'main' | 'samsa' | 'sweet';
	isVegetarian: boolean;
	allergens: string | null;
};

export type SeedPackage = {
	slug: string;
	name: string;
	contents: string;
	priceFor3Cents: number;
	priceFor5Cents: number;
};

export const seedMenuItems: SeedMenuItem[] = [
	{
		slug: 'oshi-sofi',
		name: 'Oshi Sofi',
		subtitle: 'Bukharian Plov',
		description:
			'A distinctive Bukhara-style plov made with tender beef, fragrant rice, carrots, onions, chickpeas, raisins, cumin and saffron. The meat and rice are prepared separately before being gently layered and steamed together. Often regarded as a lighter style of plov, while remaining wonderfully fragrant and satisfying.\n\n**Served with fresh tomato, cucumber and onion salad.**',
		shortDescription:
			'Traditional rice pilaf with tender beef, carrots and raisins, served with fresh tomato, cucumber and onion salad.',
		priceCents: 1500,
		unitLabel: 'portion',
		category: 'main',
		isVegetarian: false,
		allergens: 'Contains sesame.',
	},
	{
		slug: 'beef-mantu',
		name: 'Beef Mantu',
		subtitle: null,
		description:
			'Delicate handmade dumplings filled with juicy seasoned beef and onions, wrapped in thin dough and gently steamed. A comforting Central Asian classic.',
		shortDescription: 'Handmade steamed dumplings filled with beef and onions.',
		priceCents: 300,
		unitLabel: 'each',
		category: 'main',
		isVegetarian: false,
		allergens: 'Contains wheat/gluten and egg.',
	},
	{
		slug: 'beef-samsa',
		name: 'Beef Samsa',
		subtitle: null,
		description: 'Golden, oven-baked pastry filled with beef and onions.',
		shortDescription: 'Golden, oven-baked pastry filled with beef and onions.',
		priceCents: 700,
		unitLabel: 'each',
		category: 'samsa',
		isVegetarian: false,
		// Allergens still to confirm with the owner (spec §10).
		allergens: null,
	},
	{
		slug: 'pumpkin-samsa',
		name: 'Pumpkin Samsa',
		subtitle: null,
		description:
			'A gently spiced filling of naturally sweet pumpkin and onion wrapped in handmade pastry and baked until golden.',
		shortDescription:
			'A gently spiced filling of naturally sweet pumpkin and onion wrapped in handmade pastry and baked until golden.',
		priceCents: 500,
		unitLabel: 'each',
		category: 'samsa',
		isVegetarian: true,
		allergens: 'Contains wheat/gluten.',
	},
	{
		slug: 'potato-samsa',
		name: 'Potato Samsa',
		subtitle: null,
		description: 'A comforting combination of seasoned potatoes, onion and herbs enclosed in golden handmade pastry.',
		shortDescription: 'A comforting combination of seasoned potatoes, onion and herbs enclosed in golden handmade pastry.',
		priceCents: 500,
		unitLabel: 'each',
		category: 'samsa',
		isVegetarian: true,
		allergens: 'Contains wheat/gluten.',
	},
	{
		slug: 'spinach-cheese-samsa',
		name: 'Spinach & Cheese Samsa',
		subtitle: null,
		description: 'A savoury filling of spinach, cheese and herbs wrapped in handmade pastry and baked until beautifully golden.',
		shortDescription:
			'A savoury filling of spinach, cheese and herbs wrapped in handmade pastry and baked until beautifully golden.',
		priceCents: 700,
		unitLabel: 'each',
		category: 'samsa',
		isVegetarian: true,
		allergens: 'Contains wheat/gluten and milk.',
	},
	{
		slug: 'pakhlava',
		name: 'Pakhlava',
		subtitle: 'Bukharian Baklava',
		description: 'Traditional sweet layered pastry with walnuts and raisins.',
		shortDescription: 'Traditional sweet layered pastry with walnuts and raisins.',
		priceCents: 400,
		unitLabel: 'each',
		category: 'sweet',
		isVegetarian: false,
		allergens: 'Contains walnuts (tree nuts). Other allergens to confirm.',
	},
];

export const seedPackages: SeedPackage[] = [
	{
		slug: 'bukharian-plov-feast',
		name: 'Bukharian Plov Feast',
		contents: '1 plov with salad + 1 pakhlava per person',
		priceFor3Cents: 5700,
		priceFor5Cents: 9500,
	},
	{ slug: 'mantu-feast', name: 'Mantu Feast', contents: '4 beef mantu + 1 pakhlava per person', priceFor3Cents: 4800, priceFor5Cents: 8000 },
	{
		slug: 'beef-samsa-sweets',
		name: 'Beef Samsa & Sweets',
		contents: '2 beef samsa + 1 pakhlava per person',
		priceFor3Cents: 5400,
		priceFor5Cents: 9000,
	},
	{
		slug: 'vegetarian-samsa-sweets',
		name: 'Vegetarian Samsa & Sweets',
		contents: '2 vegetarian samsa + 1 pakhlava per person',
		priceFor3Cents: 4200,
		priceFor5Cents: 7000,
	},
	{
		slug: 'mixed-samsa-sweets',
		name: 'Mixed Samsa & Sweets',
		contents: '1 beef samsa + 1 vegetarian samsa + 1 pakhlava per person',
		priceFor3Cents: 4800,
		priceFor5Cents: 8000,
	},
];

/** Ordering conditions shown on Home, each as "Label: value" (the brief's proposed terms, spec §14 item 4). */
export const seedOrderConditions: string[] = [
	'Minimum order: NZ$50',
	'Advance notice: At least 48 hours',
	'Collection: Johnsonville, details after confirmation',
	'Delivery: By arrangement, fee based on location',
	'Payment: After order confirmation',
	'Catering and larger orders: Custom quote',
];

/** Settings defaults (spec §5). Values are stored as text. Keys without a default are not seeded. */
export const seedSettings: Record<string, string> = {
	min_order_cents: '5000',
	min_order_exempt_with_package: '1',
	notice_hours: '48',
	orders_paused: '0',
	orders_paused_message: 'We are not taking online orders at the moment.',
	collection_text: 'Collection in Johnsonville; details after confirmation.',
	delivery_text: 'Delivery is by arrangement. Availability and any delivery charge are confirmed with you before payment.',
	order_conditions: JSON.stringify(seedOrderConditions),
};

export type SeedPageBlock = { key: string; kind: 'text' | 'rich_text' | 'image'; value: string };

/** Editable page texts, copied verbatim from design/round3/Home.dc.html. Rich text keeps italics as *...*. */
export const seedPageBlocks: SeedPageBlock[] = [
	{ key: 'hero.tagline', kind: 'text', value: 'Authentic flavours of Bukhara, handmade in Wellington.' },
	{ key: 'story.title', kind: 'text', value: 'From Bukhara to Wellington' },
	{
		key: 'story.body',
		kind: 'rich_text',
		value: [
			'Golden Bukhara takes its name from Bukhara, one of Uzbekistan’s oldest cities and an important centre along the historic Silk Roads. Its remarkable old city, turquoise domes, madrasas and minarets reflect more than two thousand years of culture and exchange and are recognised as a UNESCO World Heritage Site. (Lonelyplanet.com).',
			'Our food celebrates the warmth and generosity of Uzbek hospitality through traditional favourites such as plov (oshi sofi), samsa, shashlik (kebab) and fresh salads. From our family kitchen to Wellington, Golden Bukhara invites you to discover the flavours, colours and spirit of Uzbekistan.',
		].join('\n\n'),
	},
	{ key: 'story.highlight', kind: 'text', value: 'Born in Bukhara. Prepared in Wellington. Shared with you.' },
	{
		key: 'history.body',
		kind: 'rich_text',
		value: [
			'When we started Golden Bukhara, we wanted to share the food we love from Bukhara with people in Wellington. For us, that starts with Osh-i Sofi. It’s the plov that tastes like home.',
			'The name is often translated as “pure plov.” One story, recorded by Bukharian writer Golib Saidov, takes us back to the 10th century, when the Samanids ruled Bukhara. In that telling, the dish began in the oasis surrounded by the old *Kampir Devor* walls. We don’t know for certain who first cooked it, but there’s another story that helps explain why it’s made the way it is.',
			'That story comes from Abdurasul Bakovul, the head cook to Bukhara’s last emir, Sayyid Olimxon. As he told his apprentices, people loved a rich plov called *Osh-i Qobuli*, and the court asked cooks and physicians to come up with a lighter version. The cooks boiled the ingredients instead of frying them at the start, finished them together over steam and added raisins for sweetness.',
			'The rice and meat start in separate pots. Then they’re layered with carrots and raisins in a copper pot called a *deg-i mis*, traditionally tinned or “whitened” on the inside. It’s served in layers, too: fluffy rice first, then golden carrots and sweet raisins, with tender meat on top. At Bukharian weddings, the cook would start before sunrise so the bride’s family could welcome guests with a plate of plov. That’s the part of the tradition we love most: good food is how you welcome people.',
			'Here in Wellington, we serve our Osh-i Sofi with tender beef and a fresh Uzbek salad. We’re happy we get to share a little of Bukhara with you, one plate at a time.',
		].join('\n\n'),
	},
	{
		key: 'history.gi_callout',
		kind: 'text',
		value:
			'On 25 December 2025, Uzbekistan’s Ministry of Justice announced that the traditional dish, under the name “Sofi Oshi,” had been registered as a geographical indication, officially recognising its connection to Bukhara.',
	},
	{
		key: 'menu.intro',
		kind: 'text',
		value: 'A taste of Bukhara, prepared with care using traditional family recipes. All our food is halal, with vegetarian options available.',
	},
	{
		key: 'menu.kitchen_note',
		kind: 'text',
		value:
			'All our dishes are prepared in the Waiora Johnsonville commercial kitchen, following New Zealand food-safety requirements, and safely transported to our markets and events for service.',
	},
	{
		key: 'packages.intro',
		kind: 'text',
		value:
			'A main dish with pakhlava for dessert, for 3 or 5 people. Vegetarian packages use pumpkin or potato samsa; spinach & cheese is NZ$2 extra per piece.',
	},
	{
		key: 'order.packages_note',
		kind: 'text',
		value: 'Vegetarian packages use pumpkin or potato samsa; spinach & cheese is NZ$2 extra per piece. Tell us your choice in special requests.',
	},
	{
		key: 'ordering.body',
		kind: 'rich_text',
		value:
			'Our menu may change depending on the market, festival or season. Follow Golden Bukhara for the latest menu, event locations and ordering information.',
	},
	{ key: 'ordering.highlight', kind: 'text', value: 'Pre-orders and catering enquiries are welcome.' },
	{
		key: 'allergen.body',
		kind: 'rich_text',
		value:
			'Please tell us about any food allergies or dietary requirements before ordering. Our food is prepared in a shared commercial kitchen, so we cannot guarantee the complete absence of allergen cross-contact.',
	},
	// Photos that belong to the page rather than to a dish. Values are R2 keys,
	// empty until scripts/upload-media.ts or the admin Content page sets them.
	...[
		'site.logo',
		'hero.photo_plov',
		'hero.photo_kazan',
		'hero.photo_mantu',
		'hero.photo_samsa',
		'hero.photo_salad',
		'story.photo_samsa',
		'story.photo_mantu',
		'history.photo_kazan',
		'history.photo_deg_side',
		'history.photo_deg_top',
		'menu.photo_samsa',
	].map((key): SeedPageBlock => ({ key, kind: 'image', value: '' })),
];
