import Box from '@mui/material/Box';
import { alpha } from '@mui/material/styles';
import type { PurchaseOrder } from './PurchaseOrdersApi';

export function poStatusLabel(status: PurchaseOrder['status']): string {
	switch (status) {
		case 'draft':
			return 'Draft';
		case 'ordered':
			return 'Ordered';
		case 'partial':
			return 'Partial';
		case 'received':
			return 'Received';
		case 'cancelled':
			return 'Cancelled';
		default:
			return status;
	}
}

function poStatusTone(status: PurchaseOrder['status']): 'neutral' | 'primary' | 'success' | 'warning' | 'error' {
	switch (status) {
		case 'received':
			return 'success';
		case 'partial':
			return 'warning';
		case 'ordered':
			return 'primary';
		case 'cancelled':
			return 'error';
		default:
			return 'neutral';
	}
}

export function PurchaseOrderStatusChip({ status }: { status: PurchaseOrder['status'] }) {
	const tone = poStatusTone(status);

	return (
		<Box
			component="span"
			sx={(theme) => {
				const main =
					tone === 'neutral'
						? theme.palette.text.secondary
						: theme.palette[tone].main;
				return {
					display: 'inline-flex',
					alignItems: 'center',
					gap: '6px',
					height: 22,
					px: 1,
					borderRadius: '999px',
					border: '1px solid',
					borderColor: alpha(main, 0.28),
					backgroundColor: alpha(main, theme.palette.mode === 'dark' ? 0.22 : 0.1),
					color: tone === 'neutral' ? theme.palette.text.secondary : theme.palette[tone].dark,
					fontSize: 12,
					fontWeight: 600,
					lineHeight: 1,
					letterSpacing: '0.01em',
					whiteSpace: 'nowrap',
					'&::before': {
						content: '""',
						width: 6,
						height: 6,
						borderRadius: '50%',
						backgroundColor: main,
						flexShrink: 0
					}
				};
			}}
		>
			{poStatusLabel(status)}
		</Box>
	);
}