'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import { URLS } from '@/configs/settingsConfig';
import { formatQty } from '@/utils/formatQty';

export type PosProductTileProps = {
	name?: string;
	thumbnail?: string | null;
	/** Stock / available quantity shown bottom-left. */
	quantity: number;
	/** Unit price or cost shown bottom-right. */
	price: number;
	/** Reorder threshold for color coding; falls back to 5 when unset. */
	minimumStockLevel?: number | null;
	/** Keyboard / list highlight (POS arrow navigation). */
	selected?: boolean;
	onClick?: () => void;
};

function stockColor(quantity: number, minimumStockLevel?: number | null) {
	const qty = Number(quantity) || 0;
	const floor =
		minimumStockLevel != null && Number.isFinite(Number(minimumStockLevel)) && Number(minimumStockLevel) > 0
			? Number(minimumStockLevel)
			: 5;
	if (qty <= 0) return 'error.main';
	if (qty <= floor) return 'warning.main';
	return 'success.main';
}

/**
 * Shared POS catalog tile — always shows media (placeholder if no thumbnail),
 * color-coded stock count bottom-left, price bottom-right.
 */
export default function PosProductTile({
	name,
	thumbnail,
	quantity,
	price,
	minimumStockLevel,
	selected = false,
	onClick
}: PosProductTileProps) {
	const hasThumb = Boolean(thumbnail);
	const qtyColor = stockColor(quantity, minimumStockLevel);
	const qtyLabel = formatQty(quantity);

	return (
		<Box
			onClick={onClick}
			aria-selected={selected || undefined}
			sx={(theme) => ({
				p: 1,
				cursor: onClick ? 'pointer' : 'default',
				borderRadius: 2,
				border: `1px solid ${
					selected
						? theme.palette.primary.main
						: theme.palette.divider
				}`,
				backgroundColor: selected ? theme.palette.action.selected : theme.palette.background.paper,
				display: 'flex',
				flexDirection: 'column',
				height: '100%',
				transition: 'border-color .18s ease, transform .18s ease, background-color .12s ease',
				willChange: 'transform',
				'&:hover': onClick
					? {
							borderColor: selected
								? theme.palette.primary.main
								: theme.palette.mode === 'dark'
									? theme.palette.grey[500]
									: theme.palette.grey[400],
							transform: 'translateY(-2px)'
						}
					: undefined,
				'&:active': onClick
					? {
							transform: 'translateY(0)'
						}
					: undefined
			})}
		>
			<Box
				sx={(theme) => ({
					position: 'relative',
					width: '100%',
					height: { xs: 88, sm: 96, md: 104 },
					borderRadius: 1.5,
					overflow: 'hidden',
					bgcolor: theme.palette.action.hover,
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center'
				})}
			>
				{hasThumb ? (
					<Box
						component="img"
						src={`${URLS.serverUrl}/images?id=${thumbnail}`}
						alt={name || 'product'}
						loading="lazy"
						decoding="async"
						sx={{
							width: '100%',
							height: '100%',
							objectFit: 'cover'
						}}
					/>
				) : (
					<FuseSvgIcon
						size={36}
						color="disabled"
					>
						heroicons-outline:photo
					</FuseSvgIcon>
				)}
			</Box>

			<Typography
				variant="body2"
				sx={{
					mt: 1,
					lineHeight: 1.3,
					minHeight: 34,
					fontWeight: 600,
					display: '-webkit-box',
					WebkitLineClamp: 2,
					WebkitBoxOrient: 'vertical',
					overflow: 'hidden'
				}}
			>
				{name || 'Untitled'}
			</Typography>

			<Box
				sx={{
					display: 'flex',
					justifyContent: 'space-between',
					alignItems: 'center',
					mt: 'auto',
					pt: 1,
					gap: 1
				}}
			>
				<Typography
					variant="caption"
					sx={{
						color: qtyColor,
						fontWeight: 700,
						fontSize: 12,
						lineHeight: 1.4,
						whiteSpace: 'nowrap'
					}}
				>
					{qtyLabel}
				</Typography>
				<Typography
					variant="body2"
					sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
				>
					GHS {Number(price || 0).toFixed(2)}
				</Typography>
			</Box>
		</Box>
	);
}

export type PosProductListRowProps = {
	name?: string;
	quantity: number;
	price: number;
	minimumStockLevel?: number | null;
	/** Keyboard / list highlight (POS arrow navigation). */
	selected?: boolean;
	onClick?: () => void;
};

/** Dense catalog row — no images, for large catalogs. */
export function PosProductListRow({
	name,
	quantity,
	price,
	minimumStockLevel,
	selected = false,
	onClick
}: PosProductListRowProps) {
	const qtyColor = stockColor(quantity, minimumStockLevel);
	const qtyLabel = formatQty(quantity);

	return (
		<Box
			onClick={onClick}
			role={onClick ? 'button' : undefined}
			tabIndex={-1}
			aria-selected={selected || undefined}
			sx={(theme) => ({
				display: 'flex',
				alignItems: 'center',
				gap: 1.25,
				px: 1.25,
				py: 0.85,
				cursor: onClick ? 'pointer' : 'default',
				borderBottom: `1px solid ${theme.palette.divider}`,
				backgroundColor: selected ? theme.palette.action.selected : theme.palette.background.paper,
				outline: selected ? `1px solid ${theme.palette.primary.main}` : 'none',
				outlineOffset: -1,
				'&:last-of-type': { borderBottom: 0 },
				'&:hover': onClick
					? {
							bgcolor: selected ? theme.palette.action.selected : theme.palette.action.hover
						}
					: undefined
			})}
		>
			<Typography
				variant="body2"
				sx={{
					flex: 1,
					minWidth: 0,
					fontWeight: 600,
					lineHeight: 1.3,
					overflow: 'hidden',
					textOverflow: 'ellipsis',
					whiteSpace: 'nowrap'
				}}
			>
				{name || 'Untitled'}
			</Typography>
			<Typography
				variant="caption"
				sx={{
					color: qtyColor,
					fontWeight: 700,
					fontSize: 12,
					whiteSpace: 'nowrap',
					flexShrink: 0,
					minWidth: 36,
					textAlign: 'right'
				}}
			>
				{qtyLabel}
			</Typography>
			<Typography
				variant="body2"
				sx={{
					fontWeight: 700,
					whiteSpace: 'nowrap',
					flexShrink: 0,
					minWidth: 72,
					textAlign: 'right'
				}}
			>
				GHS {Number(price || 0).toFixed(2)}
			</Typography>
		</Box>
	);
}
