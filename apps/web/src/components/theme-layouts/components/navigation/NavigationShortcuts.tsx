'use client';

import FuseShortcuts from '@fuse/core/FuseShortcuts';
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import useUser from '@auth/useUser';
import {
	useGetMePreferencesQuery,
	useUpdateMePreferencesMutation
} from '@/app/(control-panel)/apps/profile/ProfileApi';
import useNavigation from './hooks/useNavigation';

type NavigationShortcutsProps = {
	className?: string;
	variant?: 'horizontal' | 'vertical';
};

const STORAGE_PREFIX = 'shopynn.navShortcuts.';

function normalizeShortcuts(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<string>();
	const next: string[] = [];
	for (const item of value) {
		const id = String(item || '').trim();
		if (!id || seen.has(id)) continue;
		seen.add(id);
		next.push(id);
	}
	return next;
}

function storageKey(email?: string | null): string {
	return `${STORAGE_PREFIX}${String(email || 'anon').trim().toLowerCase() || 'anon'}`;
}

function readCachedShortcuts(email?: string | null): string[] {
	if (typeof window === 'undefined') return [];
	try {
		return normalizeShortcuts(JSON.parse(window.localStorage.getItem(storageKey(email)) || '[]'));
	} catch {
		return [];
	}
}

function writeCachedShortcuts(email: string | null | undefined, shortcuts: string[]) {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.setItem(storageKey(email), JSON.stringify(shortcuts));
	} catch {
		// Ignore quota / private-mode failures; server preferences remain the source of truth.
	}
}

/**
 * The navigation shortcuts.
 */
function NavigationShortcuts(props: NavigationShortcutsProps) {
	const { variant, className } = props;
	const { flattenNavigation: navigation } = useNavigation();
	const { data: user } = useUser();
	const email = user?.email;
	const { data: preferences, isSuccess, isError } = useGetMePreferencesQuery(undefined, {
		skip: !email
	});
	const [updatePreferences] = useUpdateMePreferencesMutation();
	const [userShortcuts, setUserShortcuts] = useState<string[]>([]);
	const dirtyRef = useRef(false);
	const hydratedRef = useRef(false);

	useEffect(() => {
		dirtyRef.current = false;
		hydratedRef.current = false;
		setUserShortcuts(email ? readCachedShortcuts(email) : []);
	}, [email]);

	useEffect(() => {
		if (!email || hydratedRef.current || dirtyRef.current) return;
		if (isError) {
			hydratedRef.current = true;
			return;
		}
		if (!isSuccess) return;
		hydratedRef.current = true;
		if (!Array.isArray(preferences?.shortcuts)) return;
		const next = normalizeShortcuts(preferences.shortcuts);
		setUserShortcuts(next);
		writeCachedShortcuts(email, next);
	}, [email, isError, isSuccess, preferences]);

	async function handleShortcutsChange(newShortcuts: string[]) {
		const next = normalizeShortcuts(newShortcuts);
		dirtyRef.current = true;
		setUserShortcuts(next);
		writeCachedShortcuts(email, next);
		try {
			await updatePreferences({ shortcuts: next }).unwrap();
		} catch {
			toast.error('Could not save shortcuts.');
		}
	}

	return (
		<FuseShortcuts
			className={className}
			variant={variant}
			navigation={navigation}
			shortcuts={userShortcuts}
			onChange={handleShortcutsChange}
		/>
	);
}

export default NavigationShortcuts;
