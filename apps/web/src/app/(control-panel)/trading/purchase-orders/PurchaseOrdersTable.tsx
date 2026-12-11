'use client';

import { useMemo } from 'react';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import ListItemIcon from '@mui/material/ListItemIcon';
import MenuItem from '@mui/material/MenuItem';
import { Paper } from '@mui/material';
import Typography from '@mui/material/Typography';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import useNavigate from '@fuse/hooks/useNavigate';
import toast from 'react-hot-toast';
import useUser from '@auth/useUser';
import { hasPermissionCodes } from '@auth/permissions';
import { useCancelPurchaseOrderMutation, type PurchaseOrder } from './PurchaseOrdersApi';
import { PurchaseOrderStatusChip } from './poStatusChip';
import { purchaseOrderPath } from '@/utils/recordPaths';

type Props = {
	orders: PurchaseOrder[];
};

function canReceiveStatus(status: PurchaseOrder['status']) {
	return status !== 'cancelled' && status !== 'received';
}

function canCancelStatus(status: PurchaseOrder['status']) {
	return status === 'draft' || status === 'ordered';
}

export default function PurchaseOrdersTable({ orders }: Props) {
	const navigate = useNavigate();
	const { data: user } = useUser();
	const canReceive = hasPermissionCodes(user, 'purchase_orders.receive');
	const canCancel = hasPermissionCodes(user, 'purchase_orders.create');
	const [cancelPo] = useCancelPurchaseOrderMutation();
	const columns = useMemo<MRT_ColumnDef<PurchaseOrder>[]>(
		() => [
			{
				accessorKey: 'created_at',
				header: 'Created',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				Cell: ({ row }) => new Date(row.original.created_at).toLocaleString()
			},
			{
				id: 'id',
				header: 'PO #',
				size: 120,
				Cell: ({ row }) => (
					<Typography
						component={Link}
						to={purchaseOrderPath(row.original.id)}
						className="underline"
						sx={{ color: 'primary.main', fontWeight: 600 }}
					>
						{`PO-${String(row.original.id).slice(0, 8).toUpperCase()}`}
					</Typography>
				)
			},
			{ accessorKey: 'supplier_name', header: 'Supplier' },
			{ accessorKey: 'warehouse_name', header: 'Store' },
			{
				accessorKey: 'status',
				header: 'Status',
				Cell: ({ row }) => <PurchaseOrderStatusChip status={row.original.status} />
			},
			{
				id: 'lines',
				header: 'Lines',
				accessorFn: (row) =>
					row.lines?.length ??
					(typeof row.line_count === 'number' ? row.line_count : '—'),
				size: 72
			},
			{
				accessorKey: 'expected_date',
				header: 'Expected',
				Cell: ({ row }) =>
					row.original.expected_date
						? new Date(row.original.expected_date).toLocaleDateString()
						: '—'
			}
		],
		[]
	);

	return (
		<Paper
			className="flex h-full w-full flex-auto flex-col overflow-hidden rounded-t-lg rounded-b-none shadow-1"
			elevation={0}
		>
			<DataTable
				initialState={{
					density: 'compact',
					showColumnFilters: false,
					showGlobalFilter: true,
					columnPinning: {
						left: [],
						right: ['mrt-row-actions']
					},
					sorting: [{ id: 'created_at', desc: true }]
				}}
				enableRowSelection={false}
				enableRowActions
				columns={columns}
				data={orders}
				renderRowActionMenuItems={({ closeMenu, row }) => {
					const po = row.original;
					const items = [
						<MenuItem
							key="open"
							onClick={() => {
								navigate(purchaseOrderPath(po.id));
								closeMenu();
							}}
						>
							<ListItemIcon>
								<FuseSvgIcon>heroicons-outline:eye</FuseSvgIcon>
							</ListItemIcon>
							Open
						</MenuItem>
					];

					if (canReceive && canReceiveStatus(po.status)) {
						items.push(
							<MenuItem
								key="receive"
								onClick={() => {
									navigate(purchaseOrderPath(po.id, '/receive'));
									closeMenu();
								}}
							>
								<ListItemIcon>
									<FuseSvgIcon>heroicons-outline:inbox-arrow-down</FuseSvgIcon>
								</ListItemIcon>
								Receive stock
							</MenuItem>
						);
					}

					if (canCancel && canCancelStatus(po.status)) {
						items.push(
							<MenuItem
								key="cancel"
								onClick={async () => {
									closeMenu();
									if (!window.confirm('Cancel this purchase order?')) return;
									try {
										await cancelPo(po.id).unwrap();
										toast.success('Purchase order cancelled.');
									} catch (e: unknown) {
										const err = e as { data?: { message?: string } };
										toast.error(err?.data?.message || 'Could not cancel.');
									}
								}}
							>
								<ListItemIcon>
									<FuseSvgIcon>heroicons-outline:x-circle</FuseSvgIcon>
								</ListItemIcon>
								Cancel PO
							</MenuItem>
						);
					}

					return items;
				}}
			/>
		</Paper>
	);
}