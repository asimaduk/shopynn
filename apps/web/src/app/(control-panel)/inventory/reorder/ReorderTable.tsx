'use client';

import { useMemo } from 'react';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import { alpha } from '@mui/material/styles';
import Link from '@fuse/core/Link';
import type { ReorderListItem } from './reorderListData';

type ReorderTableProps = {
	data: ReorderListItem[];
};

function ReorderStatusPill({ critical }: { critical: boolean }) {
	return (
		<Box
			component="span"
			sx={(theme) => {
				const tone = critical ? 'error' : 'warning';
				const main = theme.palette[tone].main;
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
					color: theme.palette[tone].dark,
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
			{critical ? 'Critical' : 'Low stock'}
		</Box>
	);
}

export default function ReorderTable({ data }: ReorderTableProps) {
	const columns = useMemo<MRT_ColumnDef<ReorderListItem>[]>(
		() => [
			{
				accessorKey: 'name',
				header: 'Product',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				Cell: ({ row }) => (
					<Typography
						component={Link}
						to={`/inventory/products`}
						className="font-medium"
						sx={{ textDecoration: 'underline' }}
					>
						{row.original.name}
					</Typography>
				)
			},
			{
				accessorKey: 'sku',
				header: 'SKU',
				size: 120
			},
			{
				accessorKey: 'currentStock',
				header: 'Current stock',
				size: 120,
				Cell: ({ row }) => {
					const { currentStock, reorderLevel } = row.original;
					const isCritical = currentStock === 0;
					return (
						<Typography
							className={`font-semibold ${isCritical ? 'text-red-600' : 'text-amber-600'}`}
						>
							{currentStock}
						</Typography>
					);
				}
			},
			{
				accessorKey: 'reorderLevel',
				header: 'Reorder level',
				size: 120
			},
			{
				accessorKey: 'warehouse',
				header: 'Warehouse',
				size: 120
			},
			{
				id: 'status',
				header: 'Status',
				size: 120,
				accessorFn: (row) => (row.currentStock === 0 ? 'critical' : 'low'),
				Cell: ({ row }) => <ReorderStatusPill critical={row.original.currentStock === 0} />
			},
			{
				accessorKey: 'reportedAt',
				header: 'Reported',
				size: 120,
				Cell: ({ row }) =>
					new Date(row.original.reportedAt).toLocaleDateString('en-US', {
						month: 'short',
						day: 'numeric',
						year: 'numeric'
					})
			}
		],
		[]
	);

	return (
		<DataTable
			columns={columns}
			data={data}
			enableRowSelection={false}
			enableRowActions={false}
			initialState={{
				density: 'compact',
				showColumnFilters: false,
				pagination: { pageSize: 10, pageIndex: 0 },
				showGlobalFilter: true
			}}
			// muiPaginationProps={{
			// 	rowsPerPageOptions: [10, 20, 30],
			// 	showRowsPerPage: true
			// }}
		/>
	);
}
