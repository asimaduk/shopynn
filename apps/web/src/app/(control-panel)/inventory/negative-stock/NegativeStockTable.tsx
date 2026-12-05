'use client';

import { useMemo } from 'react';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import Typography from '@mui/material/Typography';
import Chip from '@mui/material/Chip';
import Link from '@fuse/core/Link';
import type { NegativeStockListItem } from './NegativeStock';

type NegativeStockTableProps = {
	data: NegativeStockListItem[];
};

export default function NegativeStockTable({ data }: NegativeStockTableProps) {
	const columns = useMemo<MRT_ColumnDef<NegativeStockListItem>[]>(
		() => [
			{
				accessorKey: 'name',
				header: 'Product',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				Cell: ({ row }) => (
					<Typography
						component={Link}
						to="/inventory/products"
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
				Cell: ({ row }) => (
					<Typography className="font-semibold text-red-600">{row.original.currentStock}</Typography>
				)
			},
			{
				accessorKey: 'warehouse',
				header: 'Warehouse',
				size: 140
			},
			{
				id: 'status',
				header: 'Status',
				size: 120,
				Cell: () => (
					<Chip
						size="small"
						label="Below zero"
						color="error"
						variant="outlined"
					/>
				)
			},
			{
				accessorKey: 'reportedAt',
				header: 'Updated',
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
		/>
	);
}
