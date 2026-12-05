'use client';

import { useCallback, useState } from 'react';

export type PosCatalogViewMode = 'grid' | 'list';

const STORAGE_KEY = 'shopynn.posCatalogView';

function readStoredMode(): PosCatalogViewMode {
	if (typeof window === 'undefined') return 'grid';
	try {
		return localStorage.getItem(STORAGE_KEY) === 'list' ? 'list' : 'grid';
	} catch {
		return 'grid';
	}
}

/** Shared New Sale / New Purchase catalog layout preference (grid with images vs dense list). */
export function usePosCatalogViewMode() {
	const [mode, setModeState] = useState<PosCatalogViewMode>(readStoredMode);

	const setMode = useCallback((next: PosCatalogViewMode) => {
		setModeState(next);
		try {
			localStorage.setItem(STORAGE_KEY, next);
		} catch {
			/* ignore quota / private mode */
		}
	}, []);

	return [mode, setMode] as const;
}
