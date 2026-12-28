import { useEffect, useRef, useState } from 'preact/hooks';
import { reconcileCart } from '../../lib/cart';
import type { CartLine, Catalog } from '../../lib/pricing';

export const CART_KEY = 'gb-cart-v1';
export const MAX_QUANTITY = 99;

/** Lines from localStorage that still have a valid shape; anything else is dropped. */
function readSavedCart(): CartLine[] {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(CART_KEY) ?? '[]');
		if (!Array.isArray(parsed)) return [];
		return parsed.filter((l): l is CartLine => {
			if (typeof l !== 'object' || l === null) return false;
			const { kind, id, quantity, size } = l as Record<string, unknown>;
			const okQuantity = Number.isInteger(quantity) && (quantity as number) >= 1 && (quantity as number) <= MAX_QUANTITY;
			if (!Number.isInteger(id) || !okQuantity) return false;
			return kind === 'item' || (kind === 'package' && (size === 3 || size === 5));
		});
	} catch {
		return [];
	}
}

function saveCart(cart: CartLine[]): void {
	try {
		localStorage.setItem(CART_KEY, JSON.stringify(cart));
	} catch {
		// Private browsing or a full storage: the cart still works for this visit.
	}
}

const clamp = (q: number) => Math.max(0, Math.min(MAX_QUANTITY, q));

/**
 * The customer's cart, saved in localStorage until the request succeeds. The saved
 * cart is read after the first render (the island is also rendered on the server),
 * then brought up to date with today's catalog.
 */
export function useCart(catalog: Catalog) {
	const [cart, setCart] = useState<CartLine[]>([]);
	const [notices, setNotices] = useState<string[]>([]);
	const loaded = useRef(false);

	// Declared before the loading effect so the first run never overwrites the saved cart.
	useEffect(() => {
		if (loaded.current) saveCart(cart);
	}, [cart]);

	useEffect(() => {
		const result = reconcileCart(readSavedCart(), catalog);
		loaded.current = true;
		setCart(result.cart);
		setNotices(result.notices);
	}, []);

	const itemQuantity = (id: number) => cart.find((l) => l.kind === 'item' && l.id === id)?.quantity ?? 0;

	const setItemQuantity = (id: number, quantity: number) =>
		setCart((prev) => {
			const q = clamp(quantity);
			const exists = prev.some((l) => l.kind === 'item' && l.id === id);
			if (q === 0) return prev.filter((l) => !(l.kind === 'item' && l.id === id));
			if (!exists) return [...prev, { kind: 'item', id, quantity: q }];
			return prev.map((l) => (l.kind === 'item' && l.id === id ? { ...l, quantity: q } : l));
		});

	const addPackage = (id: number, size: 3 | 5) =>
		setCart((prev) => {
			const match = (l: CartLine) => l.kind === 'package' && l.id === id && l.size === size;
			if (!prev.some(match)) return [...prev, { kind: 'package', id, size, quantity: 1 }];
			return prev.map((l) => (match(l) ? { ...l, quantity: clamp(l.quantity + 1) } : l));
		});

	const changeLine = (index: number, delta: number) =>
		setCart((prev) =>
			prev.flatMap((l, i) => {
				if (i !== index) return [l];
				const q = clamp(l.quantity + delta);
				return q === 0 ? [] : [{ ...l, quantity: q }];
			}),
		);

	/** Empties the cart and its saved copy straight away, not after the next paint. */
	const clear = () => {
		saveCart([]);
		setCart([]);
	};

	return { cart, notices, itemQuantity, setItemQuantity, addPackage, changeLine, clear };
}
