'use client';

import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import type { PosCatalogViewMode } from './usePosCatalogViewMode';

type Props = {
	value: PosCatalogViewMode;
	onChange: (mode: PosCatalogViewMode) => void;
};

export default function PosCatalogViewToggle({ value, onChange }: Props) {
	return (
		<ToggleButtonGroup
			size="small"
			exclusive
			value={value}
			onChange={(_e, next: PosCatalogViewMode | null) => {
				if (next) onChange(next);
			}}
			aria-label="Product catalog layout"
			sx={{
				'& .MuiToggleButton-root': {
					px: 0.75,
					py: 0.35,
					borderColor: 'divider'
				}
			}}
		>
			<ToggleButton
				value="grid"
				aria-label="Grid view with images"
			>
				<Tooltip title="Grid (with images)">
					<span className="inline-flex">
						<FuseSvgIcon size={16}>heroicons-outline:squares-2x2</FuseSvgIcon>
					</span>
				</Tooltip>
			</ToggleButton>
			<ToggleButton
				value="list"
				aria-label="List view without images"
			>
				<Tooltip title="List (faster, no images)">
					<span className="inline-flex">
						<FuseSvgIcon size={16}>heroicons-outline:bars-3</FuseSvgIcon>
					</span>
				</Tooltip>
			</ToggleButton>
		</ToggleButtonGroup>
	);
}
