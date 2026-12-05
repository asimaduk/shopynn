'use client';

import { Avatar, Badge, Box, Button, Chip, IconButton, Input, Paper, Tab, Tabs, TextField, Tooltip } from '@mui/material';
import GlobalStyles from '@mui/material/GlobalStyles';
import Autocomplete from '@mui/material/Autocomplete';
import { useMemo, useState } from 'react';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import { useThemeMediaQuery } from '@fuse/hooks';
import ConfirmDialog, { PAYMENT_STATUS, PAYMENT_TYPE } from './ConfirmDialog';
import PosProductTile from '../PosProductTile';
import Typography from '@mui/material/Typography';

import { useGetProductCategoriesQuery, useGetECommerceProductsWithPaginationQuery } from '../../inventory/ECommerceApi';
import { useCreatePurchaseMutation } from '../TradingApi';
import FuseLoading from '@fuse/core/FuseLoading';
import { useGetWarehousesQuery } from '../../setups/stores/WarehouseApi';
import toast from 'react-hot-toast';
import { useGetSuppliersQuery } from '../../setups/suppliers/SupplierApi';
import { URLS } from '@/configs/settingsConfig';
import { useVoiceSearch } from '@/hooks/useVoiceSearch';

function todayYmd(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function initialsFromName(name: string): string {
	const parts = String(name || '')
		.trim()
		.split(/\s+/)
		.filter(Boolean);
	if (parts.length >= 2) {
		return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
	}
	if (parts.length === 1 && parts[0].length >= 2) return parts[0].slice(0, 2).toUpperCase();
	if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
	return '?';
}

function productLastCost(prod: any): number {
	const lastCost = Number(prod?.actual_cost);
	if (Number.isFinite(lastCost) && lastCost > 0) return lastCost;
	const unit = Number(prod?.unit_price);
	return Number.isFinite(unit) ? unit : 0;
}

/**
 * The new purchase page.
 */
function NewPurchase() {
    const [createPurchase] = useCreatePurchaseMutation();
    const isMobile = useThemeMediaQuery((theme) => theme.breakpoints.down('lg'));
    const isNarrow = useThemeMediaQuery((theme) => theme.breakpoints.down('md'));
    const [mobilePane, setMobilePane] = useState<'products' | 'cart'>('products');
    const [value] = useState('');
    const [openConfirm, setOpenConfirm] = useState(false);
    const { data: categories } = useGetProductCategoriesQuery(null, {refetchOnMountOrArgChange:true});
    const { data: suppliers } = useGetSuppliersQuery(null, {refetchOnMountOrArgChange:true});
    const { data: warehouses } = useGetWarehousesQuery(null, {refetchOnMountOrArgChange:true});
    const { data: products, isLoading } = useGetECommerceProductsWithPaginationQuery({pageType:'pos'}, {refetchOnMountOrArgChange:true});
    const [filterText, setFilterText] = useState('');
    const [orderFilterText, setOrderFilterText] = useState('');
    const voiceSearch = useVoiceSearch({
        onResult: setFilterText,
        onError: (message) => toast.error(message)
    });
    const [category, setCategory] = useState({id:0,name:''});
    const [currentOrder, setCurrentOrder] = useState([]);
    const [supplier, setSupplier] = useState<{ id?: string; name?: string } | null>(null);
    const [warehouse, setWarehouse] = useState<{ id?: string; name?: string } | null>(null);
    const [discount, setDiscount] = useState('');
    const [invoice, setInvoice] = useState('');
    const [totalQuantity, setTotalQuantity] = useState(0);
	const [processing, setProcessing] = useState(false);
    const [note, setNote] = useState("");
    const [paymentStatus, setPaymentStatus] = useState(PAYMENT_STATUS.UNPAID);
    const [paymentType, setPaymentType] = useState(PAYMENT_TYPE.CASH);
    const [amountPaid, setAmountPaid] = useState('');
    const [paymentReference, setPaymentReference] = useState('');
    const [dueDate, setDueDate] = useState('');

    const orderSubtotal = useMemo(
        () => Number(currentOrder.reduce((pr, c) => pr + (c.order_quantity * c.unit_price), 0)),
        [currentOrder]
    );
    const orderTotal = useMemo(
        () => Math.max(0, orderSubtotal - (Number(discount) || 0)),
        [orderSubtotal, discount]
    );

    const filteredProducts = useMemo(() => {
        const list = products ?? [];
        const q = filterText.trim().toLowerCase();
        return list.filter((p) => {
            const inCategory =
                category?.id == 0 || (Array.isArray(p.categories) && p.categories.indexOf(`${category?.id}`) > -1);
            if (!inCategory) return false;
            if (!q) return true;
            const name = (p.name ?? '').toLowerCase();
            const sku = (p.sku ?? '').toLowerCase();
            const barCode = String((p as { bar_code?: string }).bar_code ?? '').toLowerCase();
            return name.includes(q) || sku.includes(q) || barCode.includes(q);
        });
    }, [products, category?.id, category?.name, filterText]);

    const filteredCurrentOrder = useMemo(() => {
        const list = Array.isArray(currentOrder) ? currentOrder : [];
        const q = orderFilterText.trim().toLowerCase();
        if (!q) return list;
        return list.filter((p: any) => {
            const name = String(p?.name ?? '').toLowerCase();
            const sku = String(p?.sku ?? '').toLowerCase();
            const barCode = String(p?.bar_code ?? '').toLowerCase();
            return name.includes(q) || sku.includes(q) || barCode.includes(q);
        });
    }, [currentOrder, orderFilterText]);

    const handleChangeCategory = (catr) => {
        setCategory(catr);
    }

    const handleAddOrder = (prod) => {
        const y = currentOrder?.find(c=> c.id == prod.id);

        if(!y) {
            const x = currentOrder?.map(o=> o);
            x.unshift({...prod, order_quantity: 1, unit_price: productLastCost(prod)})
            setCurrentOrder(x);
            setTotalQuantity((prev)=> prev + 1);
        }
    }

    const handleSavePurchase = () => {
        const paidParsed = amountPaid.trim() === '' ? null : Number(String(amountPaid).replace(/,/g, ''));
        let resolvedAmountPaid = 0;
        if (paymentStatus === PAYMENT_STATUS.PAID) {
            resolvedAmountPaid = paidParsed != null && Number.isFinite(paidParsed) && paidParsed > 0
                ? paidParsed
                : orderTotal;
        } else if (paymentStatus === PAYMENT_STATUS.PARTIAL) {
            resolvedAmountPaid = paidParsed != null && Number.isFinite(paidParsed) ? paidParsed : 0;
        }

        const payload = {
            number_of_items: totalQuantity,
            total_amount: orderTotal,
            discount_amount: Number(discount),
            invoice_number: invoice,
            current_status: 1,
            notes: note,
            warehouse_id: warehouse?.id || null,
            supplier_id: supplier?.id || null,
            products: currentOrder.map(o=> ({id: o.id, quantity: Number(o.order_quantity), unit_price: Number(o.unit_price) || 0})),
            payment_status: paymentStatus,
            payment_type: paymentStatus === PAYMENT_STATUS.UNPAID ? null : paymentType,
            amount_paid: resolvedAmountPaid,
            payment_reference: paymentStatus === PAYMENT_STATUS.UNPAID ? null : (paymentReference.trim() || null),
            due_date: dueDate || null
        }

        setProcessing(true);
        createPurchase(payload)
            .then(res=> {
                if(res.data?.status === 409 || (res.error as { status?: number } | undefined)?.status === 409) {
                    toast.error(`Error: Invoice number #${invoice} already exists. Please check and try again.`)
                }
                else if(res.data?.status === 201) {
                    setSupplier(null);
                    setWarehouse(null);
                    setInvoice('')
                    setCurrentOrder([]);
                    setOrderFilterText('');
                    setNote('');
                    setTotalQuantity(0);
                    setDiscount('');
                    setPaymentStatus(PAYMENT_STATUS.UNPAID);
                    setPaymentType(PAYMENT_TYPE.CASH);
                    setAmountPaid('');
                    setPaymentReference('');
                    setDueDate('');
                    toast.success('New purchase saved successfully.');
                }
                else if(res.error) {
                    toast.error('An error occurred. Check if you are authorized to receive inventory.')
                }
                else {
                    toast.error('Something went wrong. Please try again or contact admin.')
                }
            })
            .catch(()=> {
                toast.error('An error occurred. Please try again or report to admin.')
            })
            .finally(()=> {                
                setProcessing(false)
            })
    }

	return (
		<>
			<GlobalStyles
				styles={() => ({
					html: { height: '100%', overflow: 'hidden' },
					body: { height: '100%', overflow: 'hidden' },
					'#root': {
						height: '100%',
						maxHeight: '100dvh',
						overflow: 'hidden'
					}
				})}
			/>
			<div
				className="w-full h-full min-h-0 flex flex-1 flex-col md:flex-row p-2 md:p-4 gap-2 md:gap-4"
				data-tour="purchases-shell"
			>
                {processing && (
                    <div style={{position:'absolute',top:0,left:0,right:0,bottom:0,backgroundColor:'rgba(0,0,0,.5)',zIndex:99}}>
                        <FuseLoading />
                    </div>
                )}
				{isNarrow ? (
					<Paper className="shrink-0 px-1" elevation={0} sx={{ borderBottom: 1, borderColor: 'divider' }}>
						<Tabs
							value={mobilePane}
							onChange={(_e, next: 'products' | 'cart') => setMobilePane(next)}
							variant="fullWidth"
							aria-label="Purchase products and receive order"
						>
							<Tab value="products" label="Products" />
							<Tab
								value="cart"
								label={
									<Badge
										color="primary"
										badgeContent={currentOrder.length}
										invisible={currentOrder.length === 0}
										sx={{ '& .MuiBadge-badge': { right: -10, top: 2 } }}
									>
										<span className="pr-2">Order</span>
									</Badge>
								}
							/>
						</Tabs>
					</Paper>
				) : null}
                <Paper
					className={`w-full md:w-5/7 min-h-0 flex-col flex-1 p-3 md:p-4 overflow-hidden ${
						isNarrow && mobilePane !== 'products' ? 'hidden' : 'flex'
					}`}
					sx={{ bgcolor: 'background.paper' }}
				>
                    <div className='flex w-full pb-2 flex-col sm:flex-row items-stretch sm:items-center gap-3'>
                        <Autocomplete
                            className="min-w-0 flex-1"
                            fullWidth
                            options={suppliers || []}
                            value={supplier}
                            getOptionLabel={(option: any) => option?.name || ''}
                            isOptionEqualToValue={(a, b) => String(a?.id) === String(b?.id)}
                            onChange={(_event, newValue) => {
                                setSupplier(newValue)
                            }}
                            renderInput={(params) => (
                                <TextField
                                    {...params}
                                    placeholder="Select supplier"
                                    label="Supplier"
                                    variant="outlined"
                                    InputLabelProps={{
                                        shrink: true
                                    }}
                                    sx={{
                                        "& .MuiOutlinedInput-input": {
                                            height: 5,
                                        },
                                    }}
                                />
                            )}
                        />

                        <Autocomplete
                            className="min-w-0 flex-1"
                            fullWidth
                            options={warehouses || []}
                            value={warehouse}
                            getOptionLabel={(option: any) => option?.name || ''}
                            isOptionEqualToValue={(a, b) => String(a?.id) === String(b?.id)}
                            onChange={(_event, newValue) => {
                                setWarehouse(newValue)
                            }}
                            renderInput={(params) => (
                                <TextField
                                    {...params}
                                    placeholder="Select store"
                                    label="Store"
                                    variant="outlined"
                                    InputLabelProps={{
                                        shrink: true
                                    }}
                                    sx={{
                                        "& .MuiOutlinedInput-input": {
                                            height: 5,
                                        },
                                    }}
                                />
                            )}
                        />

                        <TextField
                            className='min-w-0 flex-1'
                            placeholder="Invoice no."
                            label="Invoice"
                            variant="outlined"
                            value={invoice}
                            InputLabelProps={{
                                shrink: true
                            }}
                            onChange={(ev)=> {
                                if(ev.target.value.length < 31) {
                                    setInvoice(ev.target.value);
                                }
                            }}
                            sx={{
                                "& .MuiOutlinedInput-input": {
                                    height: 5,
                                },
                            }}
                        />
                    </div>

                    <div className="mb-1 flex w-full items-center gap-2">
                        <Paper
                            elevation={0}
                            className="flex min-w-0 flex-1 items-center rounded-lg px-2"
                            sx={{
                                height: 36,
                                minHeight: 36,
                                maxHeight: 36,
                                boxSizing: 'border-box',
                                border: 1,
                                borderColor: 'divider',
                                boxShadow: 'none',
                                overflow: 'hidden'
                            }}
                        >
                            <FuseSvgIcon
                                size={18}
                                className="mx-1.5 shrink-0"
                                color="action"
                            >
                                heroicons-outline:magnifying-glass
                            </FuseSvgIcon>
                            <Input
                                placeholder="Search name, SKU, or code..."
                                disableUnderline
                                fullWidth
                                value={filterText}
                                onChange={(event) => {
                                    setFilterText(event.target.value);
                                }}
                                inputProps={{
                                    'aria-label': 'Search products'
                                }}
                                sx={{
                                    height: 36,
                                    fontSize: 14,
                                    '& .MuiInput-input': {
                                        py: 0,
                                        height: 36,
                                        boxSizing: 'border-box'
                                    }
                                }}
                            />
                            <Tooltip
                                title={
                                    !voiceSearch.supported
                                        ? 'Voice search not supported in this browser'
                                        : voiceSearch.listening
                                            ? 'Listening… tap to stop'
                                            : 'Search by voice (product name or code)'
                                }
                            >
                                <span>
                                    <IconButton
                                        size="small"
                                        onClick={voiceSearch.toggle}
                                        disabled={!voiceSearch.supported}
                                        aria-label={voiceSearch.listening ? 'Stop voice search' : 'Voice search'}
                                        sx={{
                                            color: voiceSearch.listening ? 'error.main' : 'action.active',
                                            width: 28,
                                            height: 28,
                                            p: 0.25
                                        }}
                                    >
                                        <FuseSvgIcon size={18}>
                                            {voiceSearch.listening
                                                ? 'heroicons-solid:stop'
                                                : 'heroicons-outline:microphone'}
                                        </FuseSvgIcon>
                                    </IconButton>
                                </span>
                            </Tooltip>
                        </Paper>
                    </div>

                    {/* <TextField
                        // {...params}
                        className='w-1/3 my-1'
                        placeholder="Invoice no."
                        label="Invoice"
                        variant="outlined"
                        value={invoice}
                        InputLabelProps={{
                            shrink: true
                        }}
                        onChange={(ev)=> {
                            console.log('ev',ev.target.value);
                            if(ev.target.value.length < 31) {
                                setInvoice(ev.target.value);
                            }
                        }}
                        style={{height:50}}
                    /> */}

                    {categories?.length > 0 && (
                        <Box
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1,
                                width: '100%',
                                overflowX: 'auto',
                                py: 1.25,
                                mt: 0.5,
                                scrollbarWidth: 'thin',
                                '&::-webkit-scrollbar': { height: 6 },
                                '&::-webkit-scrollbar-thumb': {
                                    borderRadius: 3,
                                    bgcolor: 'divider'
                                }
                            }}
                        >
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ flexShrink: 0, fontWeight: 600, letterSpacing: '0.02em', pr: 0.5 }}
                            >
                                Categories
                            </Typography>
                            <Chip
                                label="All"
                                size="small"
                                onClick={() => setCategory({ id: 0, name: '' })}
                                color={category?.id === 0 ? 'primary' : 'default'}
                                variant={category?.id === 0 ? 'filled' : 'outlined'}
                                sx={{
                                    flexShrink: 0,
                                    fontWeight: category?.id === 0 ? 700 : 500,
                                    borderColor: 'divider'
                                }}
                            />
                            {categories.map((info, i) => (
                                <Chip
                                    key={info.id ?? `cat-${i}`}
                                    label={info.name}
                                    size="small"
                                    onClick={() => handleChangeCategory(info)}
                                    color={info.name === category?.name ? 'primary' : 'default'}
                                    variant={info.name === category?.name ? 'filled' : 'outlined'}
                                    sx={{
                                        flexShrink: 0,
                                        fontWeight: info.name === category?.name ? 700 : 500,
                                        borderColor: 'divider'
                                    }}
                                />
                            ))}
                        </Box>
                    )}

                    <Typography className="text-sm tracking-tight my-2">
                        Products (
                        {isLoading
                            ? '…'
                            : filteredProducts.length === (products?.length ?? 0)
                                ? filteredProducts.length
                                : `${filteredProducts.length} / ${products?.length ?? 0}`}
                        )
                    </Typography>

                    <Paper
                        className="w-full p-2 overflow-y-auto flex-1 min-h-0"
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: {
                                xs: 'repeat(2, minmax(0, 1fr))',
                                sm: 'repeat(3, minmax(0, 1fr))',
                                md: 'repeat(4, minmax(0, 1fr))',
                                lg: 'repeat(6, minmax(0, 1fr))',
                                xl: 'repeat(6, minmax(0, 1fr))',
                            },
                            gap: 1,
                            alignContent: 'start',
                            bgcolor: 'background.paper',
                        }}
                    >
                        {filteredProducts.map((product, i) => {
                            const minStock = Number((product as any)?.minimum_stock_level);
                            return (
                                <PosProductTile
                                    key={product.id ?? i}
                                    name={product.name}
                                    thumbnail={product.thumbnail}
                                    quantity={Number(product.inventory ?? 0) || 0}
                                    price={productLastCost(product)}
                                    minimumStockLevel={
                                        Number.isFinite(minStock) && minStock > 0 ? minStock : null
                                    }
                                    onClick={() => handleAddOrder(product)}
                                />
                            );
                        })}

                        {!isLoading && filteredProducts.length === 0 && (
                            <Box
                                className="col-span-full flex min-h-[min(280px,40vh)] flex-col items-center justify-center gap-1 px-6 py-10 text-center"
                                sx={(theme) => ({
                                    border: `1px dashed ${theme.palette.divider}`,
                                    borderRadius: 2,
                                    bgcolor: theme.palette.mode === 'dark' ? 'action.hover' : 'grey.50'
                                })}
                            >
                                <Box
                                    sx={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        width: 52,
                                        height: 52,
                                        borderRadius: 2,
                                        mb: 1,
                                        bgcolor: 'action.selected',
                                        color: 'text.secondary'
                                    }}
                                >
                                    <FuseSvgIcon size={26}>
                                        {filterText.trim()
                                            ? 'heroicons-outline:magnifying-glass'
                                            : 'heroicons-outline:cube'}
                                    </FuseSvgIcon>
                                </Box>
                                <Typography variant="subtitle1" fontWeight={700} color="text.primary">
                                    {filterText.trim() ? 'No matching products' : 'No products in this view'}
                                </Typography>
                                <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 340 }}>
                                    {filterText.trim()
                                        ? 'Adjust your search or clear the box to see products in this category.'
                                        : 'Try another category, or confirm inventory items are available for receiving.'}
                                </Typography>
                            </Box>
                        )}
                    </Paper>
                </Paper>
                <Paper
					className={`w-full md:w-2/7 min-h-0 h-full overflow-hidden p-3 flex-col flex-1 md:flex-none ${
						isNarrow && mobilePane !== 'cart' ? 'hidden' : 'flex'
					}`}
					sx={{ bgcolor: 'background.paper' }}
					data-tour="purchases-cart"
				>
                    <div className='flex justify-between shrink-0 items-center gap-2'>
                        <Typography variant="h6" className="font-semibold">
                            Receive Order
                        </Typography>
                    </div>
                    
                    <div className='flex items-center py-2 shrink-0 gap-2'>
                        <Avatar
                            sx={(theme) => ({
                                width: 36,
                                height: 36,
                                bgcolor: theme.palette.action.selected,
                                color: theme.palette.text.secondary,
                                fontSize: 13,
                                fontWeight: 700
                            })}
                        >
                            {initialsFromName(supplier?.name || '')}
                        </Avatar>
                        <div className="min-w-0">
                            <Typography variant="body2" className="line-clamp-1 font-medium">
                                {supplier?.name || 'No supplier set'}
                            </Typography>
                            {warehouse?.name ? (
                                <Typography variant="caption" color="text.secondary" className="line-clamp-1">
                                    {warehouse.name}
                                </Typography>
                            ) : null}
                        </div>
                    </div>

                    <Paper className="flex h-9 w-full items-center rounded-md shadow-none border border-solid mb-1 px-1.5 shrink-0" sx={{ borderColor: 'divider' }}>
                        <FuseSvgIcon size={16} color="action" className="mx-1 shrink-0">
                            heroicons-outline:magnifying-glass
                        </FuseSvgIcon>
                        <Input
                            placeholder="Filter order…"
                            disableUnderline
                            fullWidth
                            value={orderFilterText}
                            onChange={(event) => setOrderFilterText(event.target.value)}
                            inputProps={{ 'aria-label': 'Filter receive order' }}
                            sx={{ fontSize: 13 }}
                        />
                        {orderFilterText ? (
                            <IconButton
                                size="small"
                                aria-label="Clear order filter"
                                onClick={() => setOrderFilterText('')}
                            >
                                <FuseSvgIcon size={14}>heroicons-outline:x-mark</FuseSvgIcon>
                            </IconButton>
                        ) : null}
                    </Paper>

                    <div className='grow-1 flex flex-col min-h-0 flex-1 overflow-hidden'>
                        <div className='grow-1 overflow-y-auto flex-1 min-h-0'>
                            {filteredCurrentOrder.map((product,i)=> (
                                <div className='flex mb-3 items-center py-2 pr-2' key={product.id ?? i}>
                                    <span
                                        className='cursor-pointer' 
                                        onClick={()=> {
                                            const tq = totalQuantity - product.order_quantity;
                                            setTotalQuantity(tq);
                                            const co = currentOrder?.filter(o=> o.id != product.id);
                                            setCurrentOrder(co);
                                        }}>
                                        <FuseSvgIcon size={16}>heroicons-outline:trash</FuseSvgIcon>
                                    </span>
                                    {
                                        product.thumbnail ? (
                                        <img
                                            src={`${URLS.serverUrl}/images?id=${product.thumbnail}`}
                                            style={{width:40,height:40,borderRadius:3}}
                                        />
                                    ) : (
                                        <img
                                            src="/assets/images/apps/ecommerce/product-image-placeholder.png"
                                            style={{width:40,height:40,borderRadius:3}}
                                        />
                                    )}
                                    {/* <img 
                                        src='https://bestpricegh.com/cdn/shop/files/Frame1_fc88204b-97f1-4cfa-8370-c50e9ebedc78.png?v=1709821754'
                                        style={{width:40,height:40,borderRadius:3}}
                                    /> */}
                                    <div className='ml-2 flex flex-1 justify-between items-start gap-2'>
                                        <div className="min-w-0 flex-1">
                                            <Typography variant="body2" className="mb-1 line-clamp-2">
                                                {product.name}
                                            </Typography>
                                            <TextField
                                                size="small"
                                                label="Cost"
                                                type="number"
                                                value={product.unit_price}
                                                inputProps={{
                                                    min: 0,
                                                    step: '0.01',
                                                    'aria-label': `Unit cost for ${product.name}`
                                                }}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    if (val !== '' && !(Number(val) >= 0)) return;
                                                    setCurrentOrder(
                                                        currentOrder.map((p) =>
                                                            p.id == product.id ? { ...p, unit_price: val } : p
                                                        )
                                                    );
                                                }}
                                                sx={{ width: 96 }}
                                            />
                                        </div>
                                        <TextField
                                            size="small"
                                            label="Qty"
                                            type="number"
                                            value={product.order_quantity}
                                            inputProps={{
                                                min: 0,
                                                'aria-label': `Quantity for ${product.name}`
                                            }}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                if (val.length >= 9) return;
                                                if (val === '') {
                                                    const prevQty = Number(product.order_quantity) || 0;
                                                    setTotalQuantity((tq) => Math.max(0, tq - prevQty));
                                                    setCurrentOrder(
                                                        currentOrder.map((p) =>
                                                            p.id == product.id ? { ...p, order_quantity: '' } : p
                                                        )
                                                    );
                                                    return;
                                                }
                                                if (!/^\d+$/.test(val)) return;
                                                const nextQty = Number(val);
                                                const prevQty = Number(product.order_quantity) || 0;
                                                setTotalQuantity((tq) => tq - prevQty + nextQty);
                                                setCurrentOrder(
                                                    currentOrder.map((p) =>
                                                        p.id == product.id ? { ...p, order_quantity: nextQty } : p
                                                    )
                                                );
                                            }}
                                            sx={{ width: 72 }}
                                        />
                                    </div>
                                </div>
                            ))}
                            {currentOrder.length > 0 && filteredCurrentOrder.length === 0 && (
                                <Typography variant="body2" color="text.secondary" className="px-1 py-4 text-center">
                                    No order lines match “{orderFilterText.trim()}”.
                                </Typography>
                            )}
                        </div>
                        <Box
                            className="p-3 my-2 shrink-0 space-y-2"
                            sx={{ bgcolor: 'action.hover', borderRadius: 1 }}
                        >
                            <div className="flex justify-between">
                                <Typography variant="body2">Subtotal</Typography>
                                <Typography variant="body2">
                                    GHS {orderSubtotal.toFixed(2).replace(/\d(?=(\d{3})+\.)/g, '$&,')}
                                </Typography>
                            </div>
                            <div className="flex justify-between items-center gap-2">
                                <Typography variant="body2">Discount</Typography>
                                <TextField
                                    size="small"
                                    type="number"
                                    value={discount}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        if (val === '') {
                                            setDiscount('');
                                            return;
                                        }
                                        if (!/^\d*\.?\d{0,2}$/.test(val)) return;
                                        if (Number(val) < orderSubtotal) setDiscount(val);
                                    }}
                                    inputProps={{ min: 0, step: '0.01', 'aria-label': 'Discount amount' }}
                                    sx={{ width: 96 }}
                                />
                            </div>
                            <div className="flex justify-between">
                                <Typography variant="body2">Items</Typography>
                                <Typography variant="body2">{totalQuantity}</Typography>
                            </div>
                            <div className="flex justify-between pt-1 border-t border-divider">
                                <Typography variant="subtitle2" className="font-semibold">
                                    Total
                                </Typography>
                                <Typography variant="subtitle2" className="font-semibold">
                                    GHS {orderTotal.toFixed(2).replace(/\d(?=(\d{3})+\.)/g, '$&,')}
                                </Typography>
                            </div>
                        </Box>
                        <Button
                            className="my-2 shrink-0"
                            variant="contained"
                            color="secondary"
                            disabled={currentOrder.length === 0}
                            onClick={()=> {
                                if(!supplier?.id) {
                                    toast.error('Select supplier')
                                    return;
                                }
                                if(!warehouse?.id) {
                                    toast.error('Select store')
                                    return;
                                }
                                if(!invoice) {
                                    toast.error('Provide invoice number')
                                    return;
                                }
                                if(currentOrder?.length == 0) {
                                    toast.error('Select at least 1 product');
                                    return;
                                }
                                setOpenConfirm(true);
                            }}
                            size={isMobile ? 'small' : 'medium'}
                        >
                            <span className="mx-1 sm:mx-2">Proceed</span>
                        </Button>
                    </div>
                </Paper>

                <ConfirmDialog
                    open={openConfirm}
                    handleClose={(r)=> {
                        if (!r) {
                            setOpenConfirm(false);
                            return;
                        }
                        if (
                            (paymentStatus === PAYMENT_STATUS.UNPAID || paymentStatus === PAYMENT_STATUS.PARTIAL) &&
                            dueDate &&
                            dueDate < todayYmd()
                        ) {
                            toast.error('Due date cannot be before today');
                            return;
                        }
                        if (paymentStatus === PAYMENT_STATUS.PARTIAL) {
                            const paid = Number(String(amountPaid).replace(/,/g, ''));
                            if (!Number.isFinite(paid) || paid <= 0) {
                                toast.error('Enter amount paid for partial payment');
                                return;
                            }
                            if (paid >= orderTotal) {
                                toast.error('Partial amount must be less than total — use Paid instead');
                                return;
                            }
                        }
                        setOpenConfirm(false);
                        handleSavePurchase();
                    }}
                    leftText='Back'
                    message='Add optional payment details, then confirm to receive stock.'
                    rightText='Confirm & save'
                    title='Confirm Purchase'
                    summary={{
                        supplier: supplier?.name,
                        warehouse: warehouse?.name,
                        invoice,
                        items: currentOrder,
                        subtotal: orderSubtotal,
                        discount: Number(discount) || 0,
                        totalItems: totalQuantity,
                        total: orderTotal
                    }}
                    note={note}
                    onNoteChange={setNote}
                    paymentStatus={paymentStatus}
                    onPaymentStatusChange={setPaymentStatus}
                    paymentType={paymentType}
                    onPaymentTypeChange={setPaymentType}
                    amountPaid={amountPaid}
                    onAmountPaidChange={setAmountPaid}
                    paymentReference={paymentReference}
                    onPaymentReferenceChange={setPaymentReference}
                    dueDate={dueDate}
                    onDueDateChange={setDueDate}
                    onDueDateInvalid={(msg) => toast.error(msg)}
                />
			</div>
		</>
	);
}

export default NewPurchase;