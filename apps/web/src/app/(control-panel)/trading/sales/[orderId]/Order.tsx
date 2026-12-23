'use client';

import FusePageCarded from '@fuse/core/FusePageCarded';
import Button from '@mui/material/Button';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import { motion } from 'motion/react';
import { SyntheticEvent, useEffect, useMemo, useState } from 'react';
import CircularProgress from '@mui/material/CircularProgress';
import toast from 'react-hot-toast';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import useUser from '@auth/useUser';
import { hasPairedPrintAgent, sendThermalReceipt } from '@/utils/printAgent';
import { useGetWarehousesQuery } from '../../../setups/stores/WarehouseApi';
import { normalizeWarehousePrinterType } from '../../../setups/stores/models/WarehouseModel';
import SaleInvoiceDialog from '../SaleInvoiceDialog';
import ResendInvoiceButton from '../ResendInvoiceButton';
import { useParams } from 'next/navigation';
import Link from '@fuse/core/Link';
import useThemeMediaQuery from '@fuse/hooks/useThemeMediaQuery';
import FuseLoading from '@fuse/core/FuseLoading';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import FuseTabs from 'src/components/tabs/FuseTabs';
import FuseTab from 'src/components/tabs/FuseTab';
import DetailsTab from './tabs/details/DetailsTab';
import ProductsTab from './tabs/products/ProductsTab';
import { useGetSaleQuery } from '../../TradingApi';
import { saleReturnState } from '../SalesStatus';

const saleActionButtonSx = {
	textTransform: 'none',
	fontWeight: 700,
	borderRadius: 2,
	px: 1.5,
	minHeight: 38,
	boxShadow: 'none',
	'& .MuiButton-startIcon': { mr: 0.75 }
} as const;

/**
 * The purchase.
 */
function Purchase() {
	const routeParams = useParams<{ orderId: string }>();
	const { orderId } = routeParams;

	const {
		data: order,
		isLoading,
		isError
	} = useGetSaleQuery(orderId, {
		skip: !orderId
	});

	const isMobile = useThemeMediaQuery((_theme) => _theme.breakpoints.down('lg'));

	const [tabValue, setTabValue] = useState('details');
	const [invoiceOpen, setInvoiceOpen] = useState(false);
	const [reprinting, setReprinting] = useState(false);
	const [agentPaired, setAgentPaired] = useState(false);
	const { data: user } = useUser();
	const { data: warehouses } = useGetWarehousesQuery(undefined);

	useEffect(() => {
		setAgentPaired(hasPairedPrintAgent());
	}, []);

	const saleWarehouseId = (order as { warehouse_id?: string } | undefined)?.warehouse_id;
	const printerType = normalizeWarehousePrinterType(
		Array.isArray(warehouses)
			? (warehouses as { id?: string; printer_type?: string }[]).find(
					(w) => String(w?.id) === String(saleWarehouseId)
				)?.printer_type
			: undefined
	);
	const canReprint = printerType === 'thermal' || (printerType === 'any' && agentPaired);
	const returnState = saleReturnState(
		(order as { total_amount?: unknown } | undefined)?.total_amount,
		(order as { returned_amount?: unknown } | undefined)?.returned_amount
	);
	const fullyReturned = returnState === 'full';

	const receiptOrder = useMemo(() => {
		if (!order) return null;
		const row = order as Record<string, unknown>;
		const company = user?.company;
		return {
			...row,
			cashier: [row.attendant_first_name, row.attendant_last_name].filter(Boolean).join(' '),
			warehouse: row.warehouse_name || '',
			company: {
				name: company?.name || 'Shopynn',
				organization: company?.organization || '',
				address: company?.address || '',
				phone: company?.phone || ''
			}
		};
	}, [order, user]);

	const handleReprint = async () => {
		if (!receiptOrder || reprinting) return;
		setReprinting(true);
		try {
			const result = await sendThermalReceipt(receiptOrder, { reprint: true });
			if (result.ok) toast.success(result.message);
			else toast.error(result.message);
		} finally {
			setReprinting(false);
		}
	};

	/**
	 * Tab Change
	 */
	function handleTabChange(event: SyntheticEvent, value: string) {
		setTabValue(value);
	}

	if (isLoading) {
		return <FuseLoading />;
	}

	if (isError) {
		return (
			<motion.div
				initial={{ opacity: 0 }}
				animate={{ opacity: 1, transition: { delay: 0.1 } }}
				className="flex flex-col flex-1 items-center justify-center h-full"
			>
				<Typography
					color="text.secondary"
					variant="h5"
				>
					There is no such sale!
				</Typography>
				<Button
					className="mt-6"
					component={Link}
					variant="outlined"
					to="/trading/purchases"
					color="inherit"
				>
					Go to sales page
				</Button>
			</motion.div>
		);
	}

	return (
		<>
		<FusePageCarded
			header={
				order && (
					<div className="flex flex-1 flex-col py-8">
						<motion.div
							initial={{ x: 20, opacity: 0 }}
							animate={{ x: 0, opacity: 1, transition: { delay: 0.3 } }}
						>
							<PageBreadcrumb className="mb-2" currentTitle={order.invoice_number} />
						</motion.div>

						<motion.div
							initial={{ x: -20, opacity: 0 }}
							animate={{ x: 0, opacity: 1, transition: { delay: 0.3 } }}
							className="flex flex-1 flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0"
						>
							<div className="flex flex-col min-w-0">
								<Typography className="text-2xl truncate font-semibold">
									{`Invoice ${order.invoice_number}`}
								</Typography>
								<Typography variant="caption" className="font-medium">
									{`To: ${order.customer || 'Walk-In Customer'}`}
								</Typography>
							</div>
							<div className="flex flex-wrap items-center gap-2">
								<Box
									sx={{
										display: 'flex',
										flexWrap: 'wrap',
										alignItems: 'center',
										gap: 0.75,
										p: 0.5,
										borderRadius: 2.5,
										border: '1px solid',
										borderColor: 'divider',
										bgcolor: 'background.paper'
									}}
								>
									<Button
										variant="text"
										disabled={fullyReturned}
										component={fullyReturned ? 'button' : Link}
										to={
											fullyReturned
												? undefined
												: `/trading/sales/returns/new?saleId=${encodeURIComponent(orderId)}`
										}
										startIcon={<FuseSvgIcon size={18}>heroicons-outline:arrow-uturn-left</FuseSvgIcon>}
										sx={{
											...saleActionButtonSx,
											color: fullyReturned ? 'text.disabled' : 'warning.dark',
											bgcolor: (theme) =>
												fullyReturned
													? alpha(theme.palette.text.primary, 0.04)
													: alpha(theme.palette.warning.main, 0.12),
											'&:hover': {
												bgcolor: (theme) => alpha(theme.palette.warning.main, 0.2)
											}
										}}
									>
										{fullyReturned ? 'Returned' : returnState === 'partial' ? 'Return more' : 'Return'}
									</Button>
									{canReprint ? (
										<Button
											variant="text"
											onClick={handleReprint}
											disabled={reprinting}
											startIcon={
												reprinting ? (
													<CircularProgress size={16} color="inherit" />
												) : (
													<FuseSvgIcon size={18}>heroicons-outline:printer</FuseSvgIcon>
												)
											}
											sx={{
												...saleActionButtonSx,
												color: 'text.primary',
												bgcolor: (theme) => alpha(theme.palette.primary.main, 0.08),
												'&:hover': {
													bgcolor: (theme) => alpha(theme.palette.primary.main, 0.14)
												}
											}}
										>
											{reprinting ? 'Printing…' : 'Reprint receipt'}
										</Button>
									) : null}
								</Box>
								<Button
									variant="contained"
									color="secondary"
									onClick={() => setInvoiceOpen(true)}
									startIcon={<FuseSvgIcon size={18}>heroicons-outline:paper-airplane</FuseSvgIcon>}
									sx={{ ...saleActionButtonSx, minHeight: 48 }}
								>
									Send invoice
								</Button>
								<ResendInvoiceButton
									saleId={orderId}
									invoiceNumber={order.invoice_number}
									customerName={order.customer}
									customerEmail={(order as { customer_email?: string }).customer_email}
									size="medium"
								/>
							</div>
						</motion.div>
					</div>
				)
			}
			content={
				<div className="p-4 sm:p-6 w-full">
					<FuseTabs
						className="mb-8"
						value={tabValue}
						onChange={handleTabChange}
					>
						<FuseTab
							value="details"
							label="Sale Details"
						/>
						<FuseTab
							value="products"
							label="Products"
						/>
					</FuseTabs>
					{order && (
						<>
							{tabValue === 'details' && <DetailsTab />}
							{tabValue === 'products' && <ProductsTab />}
						</>
					)}
				</div>
			}
			scroll={isMobile ? 'normal' : 'content'}
		/>
		{order ? (
			<SaleInvoiceDialog
				open={invoiceOpen}
				onClose={() => setInvoiceOpen(false)}
				order={receiptOrder}
				saleId={orderId}
				printerType={printerType}
				reprint
			/>
		) : null}
		</>
	);
}

export default Purchase;
