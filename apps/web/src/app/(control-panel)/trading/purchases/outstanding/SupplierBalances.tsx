'use client';

import FusePageCarded from '@fuse/core/FusePageCarded';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import TablePagination from '@mui/material/TablePagination';
import { motion } from 'motion/react';
import Link from '@fuse/core/Link';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import FuseLoading from '@fuse/core/FuseLoading';
import { useEffect, useMemo, useState } from 'react';
import { useGetOutstandingApQuery } from '../../TradingApi';
import { formatGhsCurrency } from '../../../dashboards/analytics/daily-sales/formatGhsCurrency';
import useThemeMediaQuery from '@fuse/hooks/useThemeMediaQuery';

/**
 * Supplier AP balances for unpaid / partial purchases.
 */
function SupplierBalancesPage() {
	const isMobile = useThemeMediaQuery((theme) => theme.breakpoints.down('lg'));
	const [mode, setMode] = useState<'supplier' | 'purchases'>('supplier');
	const [supplierFilter, setSupplierFilter] = useState<string | undefined>();
	const [page, setPage] = useState(0);
	const [rowsPerPage, setRowsPerPage] = useState(20);

	const queryArg = useMemo(() => {
		if (mode === 'supplier' && !supplierFilter) {
			return { group_by: 'supplier' };
		}
		return supplierFilter ? { supplier_id: supplierFilter } : {};
	}, [mode, supplierFilter]);

	const { data, isLoading, isFetching } = useGetOutstandingApQuery(queryArg);

	const suppliers = data?.suppliers || [];
	const items = data?.items || [];
	const total = Number(data?.total_outstanding) || 0;
	const showingSuppliers = mode === 'supplier' && !supplierFilter;
	const rows = showingSuppliers ? suppliers : items;

	useEffect(() => {
		setPage(0);
	}, [mode, supplierFilter, rowsPerPage]);

	useEffect(() => {
		const maxPage = Math.max(0, Math.ceil(rows.length / rowsPerPage) - 1);
		if (page > maxPage) setPage(maxPage);
	}, [rows.length, rowsPerPage, page]);

	const pagedRows = useMemo(
		() => rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
		[rows, page, rowsPerPage]
	);

	const pagination =
		rows.length > 0 ? (
			<TablePagination
				component="div"
				count={rows.length}
				page={page}
				onPageChange={(_e, next) => setPage(next)}
				rowsPerPage={rowsPerPage}
				onRowsPerPageChange={(e) => {
					setRowsPerPage(parseInt(e.target.value, 10));
					setPage(0);
				}}
				rowsPerPageOptions={[10, 20, 50, 100]}
			/>
		) : null;

	return (
		<FusePageCarded
			header={
				<div className="flex flex-1 flex-col py-8">
					<motion.div
						initial={{ x: 20, opacity: 0 }}
						animate={{ x: 0, opacity: 1, transition: { delay: 0.2 } }}
					>
						<PageBreadcrumb className="mb-2" />
					</motion.div>
					<div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
						<div>
							<Typography className="text-3xl font-extrabold tracking-tight">Supplier balances</Typography>
							<Typography color="text.secondary" className="mt-1">
								{formatGhsCurrency(total, 2, 2)} outstanding
							</Typography>
						</div>
						<div className="flex items-center gap-2">
							<ToggleButtonGroup
								size="small"
								exclusive
								value={mode}
								onChange={(_e, v) => {
									if (!v) return;
									setMode(v);
									setSupplierFilter(undefined);
								}}
							>
								<ToggleButton value="supplier">By supplier</ToggleButton>
								<ToggleButton value="purchases">By purchase</ToggleButton>
							</ToggleButtonGroup>
							<Button component={Link} to="/trading/purchases" variant="outlined">
								All purchases
							</Button>
						</div>
					</div>
				</div>
			}
			content={
				<div className="p-4 sm:p-6 w-full">
					{isLoading || isFetching ? (
						<FuseLoading />
					) : showingSuppliers ? (
						suppliers.length === 0 ? (
							<Typography color="text.secondary">No outstanding supplier balances.</Typography>
						) : (
							<>
								<div className="table-responsive border rounded-md">
									<table className="simple">
										<thead>
											<tr>
												<th>
													<Typography className="font-semibold">Supplier</Typography>
												</th>
												<th>
													<Typography className="font-semibold">Phone</Typography>
												</th>
												<th>
													<Typography className="font-semibold">Open purchases</Typography>
												</th>
												<th>
													<Typography className="font-semibold">Balance</Typography>
												</th>
												<th />
											</tr>
										</thead>
										<tbody>
											{pagedRows.map((s: any) => (
												<tr key={s.supplier_id}>
													<td>{s.supplier_name || '—'}</td>
													<td>{s.supplier_phone || '—'}</td>
													<td>{s.open_purchases}</td>
													<td className="tabular-nums">
														{formatGhsCurrency(Number(s.balance_due) || 0, 2, 2)}
													</td>
													<td>
														<Button
															size="small"
															onClick={() => {
																setSupplierFilter(s.supplier_id);
																setMode('purchases');
															}}
														>
															View purchases
														</Button>
													</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
								{pagination}
							</>
						)
					) : items.length === 0 ? (
						<Typography color="text.secondary">No outstanding purchases.</Typography>
					) : (
						<>
							<div className="table-responsive border rounded-md">
								<table className="simple">
									<thead>
										<tr>
											<th>
												<Typography className="font-semibold">Invoice</Typography>
											</th>
											<th>
												<Typography className="font-semibold">Supplier</Typography>
											</th>
											<th>
												<Typography className="font-semibold">Paid</Typography>
											</th>
											<th>
												<Typography className="font-semibold">Balance</Typography>
											</th>
											<th>
												<Typography className="font-semibold">Date</Typography>
											</th>
											<th />
										</tr>
									</thead>
									<tbody>
										{pagedRows.map((p: any) => (
											<tr key={p.id}>
												<td>#{p.invoice_number || p.id}</td>
												<td>{p.supplier || '—'}</td>
												<td className="tabular-nums">
													{formatGhsCurrency(Number(p.amount_paid) || 0, 2, 2)}
												</td>
												<td className="tabular-nums">
													{formatGhsCurrency(Number(p.balance_due) || 0, 2, 2)}
												</td>
												<td>
													{p.created_at ? new Date(p.created_at).toLocaleDateString() : '—'}
												</td>
												<td>
													<Button
														size="small"
														component={Link}
														to={`/trading/purchases/${p.id}`}
													>
														Open
													</Button>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
							{pagination}
						</>
					)}
				</div>
			}
			scroll={isMobile ? 'normal' : 'content'}
		/>
	);
}

export default SupplierBalancesPage;
