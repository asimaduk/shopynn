'use client';

import ToggleButton from '@mui/material/ToggleButton';
import Tooltip from '@mui/material/Tooltip';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';

export type PosCatalogSortMode = 'default' | 'az' | 'za';

type Props = {
	value: PosCatalogSortMode;
	onChange: (mode: PosCatalogSortMode) => void;
};

const NEXT: Record<PosCatalogSortMode, PosCatalogSortMode> = {
	default: 'az',
	az: 'za',
	za: 'default'
};

const LABEL: Record<PosCatalogSortMode, string> = {
	default: 'Sort A–Z',
	az: 'Sorted A–Z (click for Z–A)',
	za: 'Sorted Z–A (click for default)'
};

export default function PosCatalogSortButton({ value, onChange }: Props) {
	const active = value !== 'default';

	return (
		<Tooltip title={LABEL[value]}>
			<span className="inline-flex">
				<ToggleButton
					size="small"
					value="sort"
					selected={active}
					aria-label={LABEL[value]}
					aria-pressed={active}
					onChange={() => onChange(NEXT[value])}
					sx={{
						px: 0.75,
						py: 0.35,
						borderColor: 'divider',
						'&.Mui-selected': {
							borderColor: 'primary.main'
						}
					}}
				>
					<FuseSvgIcon size={16}>
						{value === 'za' ? 'heroicons-outline:bars-arrow-up' : 'heroicons-outline:bars-arrow-down'}
					</FuseSvgIcon>
				</ToggleButton>
			</span>
		</Tooltip>
	);
}

/** Sort catalog rows by product name when a sort mode is active. */
export function sortPosCatalogProducts<T extends { name?: string | null }>(
	list: T[],
	mode: PosCatalogSortMode
): T[] {
	if (mode === 'default' || list.length < 2) return list;
	const sorted = [...list].sort((a, b) =>
		String(a.name ?? '').localeCompare(String(b.name ?? ''), undefined, { sensitivity: 'base' })
	);
	return mode === 'za' ? sorted.reverse() : sorted;
}
