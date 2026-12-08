import Chip from '@mui/material/Chip';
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

export function poStatusColor(
	status: PurchaseOrder['status']
): 'default' | 'primary' | 'success' | 'warning' | 'error' {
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
			return 'default';
	}
}

export function PurchaseOrderStatusChip({ status }: { status: PurchaseOrder['status'] }) {
	return (
		<Chip size="small" label={poStatusLabel(status)} color={poStatusColor(status)} variant="outlined" />
	);
}