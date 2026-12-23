const SHOP_LOCAL_KEYS = ['_PRODUCTS_.', 'persist:root'];

/** Drop shop data kept on this browser after sign-out or idle lock. */
export function clearShopLocalData() {
	if (typeof window === 'undefined') return;

	for (const key of SHOP_LOCAL_KEYS) {
		window.localStorage.removeItem(key);
	}

	const doomed: string[] = [];
	for (let i = 0; i < window.localStorage.length; i += 1) {
		const key = window.localStorage.key(i);
		if (!key) continue;
		if (
			key.startsWith('persist:') ||
			key.startsWith('shopynn.held') ||
			key.startsWith('heldSale') ||
			key.startsWith('shopynn.navShortcuts.')
		) {
			doomed.push(key);
		}
	}
	doomed.forEach((key) => window.localStorage.removeItem(key));
}
