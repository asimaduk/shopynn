'use client';
import toast from 'react-hot-toast';
import { loadShowInvoiceAfterSale, sendThermalReceipt } from '@/utils/printAgent';

import {
	Badge,
	Box,
	Button,
	Chip,
	IconButton,
	Input,
	Paper,
	Skeleton,
	Stack,
	Tab,
	Tabs,
	TextField,
	Tooltip,
	Typography
} from '@mui/material';
import GlobalStyles from '@mui/material/GlobalStyles';
import Autocomplete from '@mui/material/Autocomplete';
import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import { useThemeMediaQuery } from '@fuse/hooks';
import SelectHeldSale from './SelectHeldSale';
import ConfirmDialog from './ConfirmDialog';
import StockNoticeDialog from './StockNoticeDialog';
import PosProductTile, { PosProductListRow } from '../PosProductTile';
import PosCatalogViewToggle from '../PosCatalogViewToggle';
import PosCatalogSortButton, {
	sortPosCatalogProducts,
	type PosCatalogSortMode
} from '../PosCatalogSortButton';
import { usePosCatalogViewMode } from '../usePosCatalogViewMode';
import PaymentDialog, { type PosCartSnapshot } from './PaymentDialog';
import A4ReceiptPreviewDialog, { type A4SaleReceiptPayload } from './A4ReceiptPreviewDialog';
import SaleInvoiceDialog from '../sales/SaleInvoiceDialog';
import { consumeResumeParkedMomo } from '../pos-momo-payments/resumeParkedMomo';

import ContactsApi from '../../users/customers/ContactsApi';
import ECommerceApi, { EcommerceProduct, useGetECommerceProductsWithPaginationQuery } from '../../inventory/ECommerceApi';
import { useGetWarehousesQuery } from '../../setups/stores/WarehouseApi';
import { normalizeWarehousePrinterType } from '../../setups/stores/models/WarehouseModel';
import { allocateNextInvoiceNumber, loadInvoiceNumberingConfig } from '@/utils/invoiceNumbering';
import PosShiftBar from './PosShiftBar';
import { store } from 'src/store/store';

import { useAppDispatch, useAppSelector } from 'src/store/hooks';
import { addItem, removeItem } from '../pending/pendingSalesSlice';
import useUser from '@auth/useUser';

import { addHeldItem, setProducts, setCategories, setCustomers, selectProducts, selectCategories, selectCustomers, selectHeldSales } from './newSaleSlice';
import FuseLoading from '@fuse/core/FuseLoading';
import { useCreateSaleMutation } from '../TradingApi';
import { URLS } from '@/configs/settingsConfig';
import { hasPermissionCodes } from '@auth/permissions';
import { useVoiceSearch } from '@/hooks/useVoiceSearch';
import {
	getBulkDiscountFromCompany,
	normalizeBulkDiscount,
	resolveSaleUnitPrice,
	lineDiscountAmount,
	lineTotal as calcLineTotal,
	isNonRetryableSaleError,
	isInsufficientStockError,
	getSaleApiErrorMessage,
	getInsufficientStockItems,
	formatInsufficientStockMessage,
} from '@/utils/bulkDiscount';
import { useGetCompanyProfileQuery } from '../../company-profile/CompanyProfileApi';
import { formatQty } from '@/utils/formatQty';
import { formatPhoneLocal } from '@/utils/formatContact';

const customerLabel = (c: any): string => {
	const name = String(c?.name || '').trim();
	const phone = c?.phone ? formatPhoneLocal(c.phone).replace(/\s/g, '') : '';
	return phone ? `${phone} - ${name}` : name;
};

const _PRODUCTS_ = "_PRODUCTS_.";
function safeString(v: any): string {
    if (typeof v === 'string') return v;
    if (v == null) return '';
    return String(v);
}

function getErrorCode(err: any): string {
    return safeString(err?.response?.data?.code || err?.response?.data?.error?.code || err?.response?.data?.data?.code).toUpperCase();
}

function getErrorMessage(err: any): string {
    return safeString(err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Upload failed.');
}

/** Quantity to show in POS grid: per-store when catalog provides `stores_quantities`, else general inventory. */
function getPosProductDisplayQty(prod: EcommerceProduct, warehouseId: string | number | null): number {
	const storesQuantities: unknown[] = Array.isArray((prod as any)?.stores_quantities)
		? (prod as any).stores_quantities
		: [];
	if (storesQuantities.length > 0 && warehouseId != null) {
		const storeQtyMatch = storesQuantities.find(
			(item: any) => String(item?.warehouse_id) === String(warehouseId)
		) as { quantity_available?: unknown } | undefined;
		const q = Number(storeQtyMatch?.quantity_available);
		return Number.isFinite(q) ? q : 0;
	}
	return Number((prod as any)?.inventory ?? 0) || 0;
}

function getPosProductMinStock(prod: EcommerceProduct, warehouseId: string | number | null): number | null {
	const storesQuantities: unknown[] = Array.isArray((prod as any)?.stores_quantities)
		? (prod as any).stores_quantities
		: [];
	if (storesQuantities.length > 0 && warehouseId != null) {
		const storeQtyMatch = storesQuantities.find(
			(item: any) => String(item?.warehouse_id) === String(warehouseId)
		) as { minimum_stock_level?: unknown } | undefined;
		const m = Number(storeQtyMatch?.minimum_stock_level);
		return Number.isFinite(m) && m > 0 ? m : null;
	}
	const m = Number((prod as any)?.minimum_stock_level);
	return Number.isFinite(m) && m > 0 ? m : null;
}

function productAllowsFractional(prod: { allows_fractional_qty?: unknown } | null | undefined): boolean {
	return prod?.allows_fractional_qty === true || prod?.allows_fractional_qty === 'true';
}

function productQtyStep(prod: { qty_step?: unknown; allows_fractional_qty?: unknown } | null | undefined): number {
	const step = Number(prod?.qty_step);
	if (Number.isFinite(step) && step > 0) return step;
	return productAllowsFractional(prod) ? 0.1 : 1;
}

function productUnitLabel(prod: { measurement_unit?: unknown; unit?: unknown } | null | undefined): string {
	const u = String(prod?.measurement_unit || prod?.unit || '').trim();
	return u || 'unit';
}

/**
 * The new sale page.
 */
function NewSale() {
    const dispatch = useAppDispatch();
    const [createSale] = useCreateSaleMutation();

    const contentRef = useRef<HTMLDivElement>(null);
    const { data: user } = useUser();
	const { data: companyProfile } = useGetCompanyProfileQuery(undefined, { refetchOnMountOrArgChange: true });
	const [processing, setProcessing] = useState(false);
	const [stockNotice, setStockNotice] = useState<{ open: boolean; title: string; message: string }>({
		open: false,
		title: 'Not enough stock',
		message: ''
	});

	const showStockNotice = useCallback((message: string, title = 'Not enough stock') => {
		setStockNotice({ open: true, title, message });
	}, []);
	const bulkDiscount = useMemo(() => {
		if (companyProfile?.bulkDiscount) {
			return normalizeBulkDiscount(companyProfile.bulkDiscount);
		}
		return getBulkDiscountFromCompany((user as any)?.company);
	}, [companyProfile, user]);

    // const products = useAppSelector(selectProducts);
    const { data: __products, currentData, isLoading } = useGetECommerceProductsWithPaginationQuery(
        { pageType: 'pos' },
        { refetchOnMountOrArgChange: true }
    );
    const [products, __setProducts] = useState([]);
    const { data: warehouses } = useGetWarehousesQuery(null, {refetchOnMountOrArgChange:true});

    const categories = useAppSelector(selectCategories);
    const customers_data = useAppSelector(selectCustomers);
    const heldSales = useAppSelector(selectHeldSales);
    const heldCount = Array.isArray(heldSales) ? heldSales.length : 0;

    const isMobile = useThemeMediaQuery((theme) => theme.breakpoints.down('lg'));
    const isNarrow = useThemeMediaQuery((theme) => theme.breakpoints.down('md'));
    const isSmUp = useThemeMediaQuery((theme) => theme.breakpoints.up('sm'));
    const isMdUp = useThemeMediaQuery((theme) => theme.breakpoints.up('md'));
    const isLgUp = useThemeMediaQuery((theme) => theme.breakpoints.up('lg'));
    /** Matches catalog grid `gridTemplateColumns` breakpoints. */
    const gridColumnCount = isLgUp ? 6 : isMdUp ? 4 : isSmUp ? 3 : 2;
    const [mobilePane, setMobilePane] = useState<'products' | 'cart'>('products');
    const [catalogView, setCatalogView] = usePosCatalogViewMode();
    const [catalogSort, setCatalogSort] = useState<PosCatalogSortMode>('default');
    const canMultiStores = hasPermissionCodes(user, 'stores.multi_access');
    const [openHeld, setOpenHeld] = useState(false);
    const [selectedValue, setSelectedValue] = useState(null);
    const [openConfirm, setOpenConfirm] = useState(false);
    const [openPayment, setOpenPayment] = useState(false);
    const [resumeMomo, setResumeMomo] = useState<{
        transactionRef: string;
        phone?: string;
        provider?: string;
        chargePaid?: boolean;
        statusText?: string;
    } | null>(null);
    const resumeConsumedRef = useRef(false);
    const [a4ReceiptPreview, setA4ReceiptPreview] = useState<{ open: boolean; payload: A4SaleReceiptPayload | null }>({
        open: false,
        payload: null
    });
    const [invoiceShare, setInvoiceShare] = useState<{
        open: boolean;
        order: Record<string, unknown> | null;
        saleId?: string;
        autoPrintThermal?: boolean;
    }>({ open: false, order: null });
    const [buyers, setBuyers] = useState([]);
    const [category, setCategory] = useState({id:0,name:''});
    const [currentOrder, setCurrentOrder] = useState([]);
    const [customer, setCustomer] = useState(null);
    const [filterText, setFilterText] = useState('');
    const [cartFilterText, setCartFilterText] = useState('');
    const [warehouse, setWarehouse] = useState(null);
    /** Highlighted catalog row for ↑/↓/Enter (desktop POS-style). */
    const [selectedProductIndex, setSelectedProductIndex] = useState(-1);
    const catalogScrollRef = useRef<HTMLDivElement>(null);
    const filteredProductsRef = useRef<EcommerceProduct[]>([]);
    const selectedProductIndexRef = useRef(-1);
    const catalogViewRef = useRef(catalogView);
    const gridColumnCountRef = useRef(gridColumnCount);
    catalogViewRef.current = catalogView;
    gridColumnCountRef.current = gridColumnCount;

    const voiceSearch = useVoiceSearch({
        onResult: setFilterText,
        onError: (message) => toast.error(message)
    });

	// Sync catalog from RTK (persisted + live). Local quantity patches stay until a new server payload arrives.
	useEffect(() => {
		const server = currentData ?? __products;
		if (!Array.isArray(server)) return;
		__setProducts(server);
	}, [currentData, __products]);

	const resolvedWarehouseId = useMemo(() => {
		return (
			(canMultiStores ? warehouse?.id : (user as any)?.warehouse?.id) ?? warehouse?.id ?? null
		);
	}, [canMultiStores, warehouse?.id, user]);

	/** Full warehouse row (includes `printer_type`); list API is authoritative vs session `{ id, name }`. */
	const warehouseRecordForPrinting = useMemo(() => {
		const id = resolvedWarehouseId;
		if (id != null && Array.isArray(warehouses)) {
			const row = warehouses.find((w: { id?: string }) => String(w?.id) === String(id));
			if (row) return row;
		}
		return warehouse ?? (user as any)?.warehouse ?? null;
	}, [resolvedWarehouseId, warehouses, warehouse, user]);

	/** The picker shows "phone - name"; parked carts restore just the name. */
	const selectedCustomer = useMemo(() => {
		if (!customer || !Array.isArray(customers_data)) return null;
		const label = String(customer);
		return (
			customers_data.find((c: any) => customerLabel(c) === label) ||
			customers_data.find((c: any) => `${c.phone} - ${c.name}` === label) ||
			customers_data.find((c: any) => c.name === label) ||
			null
		);
	}, [customer, customers_data]);

	const walkInCustomer = useMemo(
		() => (Array.isArray(customers_data) ? customers_data.find((c: any) => c?.is_walk_in) || null : null),
		[customers_data]
	);
	const creditCustomerId = selectedCustomer && !selectedCustomer.is_walk_in ? selectedCustomer.id : null;

    const filteredProducts = useMemo(() => {
        const list = Array.isArray(products) ? products : [];
        const q = filterText.trim().toLowerCase();
        const filtered = list.filter((p) => {
            const inCategory =
                category?.id == 0 ||
                (Array.isArray(p.categories) && p.categories.indexOf(category?.id) > -1);
            if (!inCategory) return false;
            if (!q) return true;
            const name = (p.name ?? '').toLowerCase();
            const sku = (p.sku ?? '').toLowerCase();
            const barCode = String((p as { bar_code?: string }).bar_code ?? '').toLowerCase();
            return name.includes(q) || sku.includes(q) || barCode.includes(q);
        });
        return sortPosCatalogProducts(filtered, catalogSort);
    }, [products, category?.id, filterText, catalogSort]);

    filteredProductsRef.current = filteredProducts;
    selectedProductIndexRef.current = selectedProductIndex;

    /** Reset highlight when search / category / sort changes. */
    useEffect(() => {
        setSelectedProductIndex(filteredProducts.length > 0 ? 0 : -1);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only when filter axes change
    }, [filterText, category?.id, catalogSort]);

    /** Keep highlight in range; select first when catalog becomes available. */
    useEffect(() => {
        setSelectedProductIndex((idx) => {
            if (filteredProducts.length === 0) return -1;
            if (idx < 0) return 0;
            if (idx >= filteredProducts.length) return filteredProducts.length - 1;
            return idx;
        });
    }, [filteredProducts.length]);

    /** Scroll highlighted product into view. */
    useEffect(() => {
        if (selectedProductIndex < 0) return;
        const root = catalogScrollRef.current;
        if (!root) return;
        const el = root.querySelector(`[data-pos-index="${selectedProductIndex}"]`) as HTMLElement | null;
        el?.scrollIntoView({ block: 'nearest' });
    }, [selectedProductIndex, catalogView]);

    const filteredCurrentOrder = useMemo(() => {
        const list = Array.isArray(currentOrder) ? currentOrder : [];
        const q = cartFilterText.trim().toLowerCase();
        if (!q) return list;
        return list.filter((p: any) => {
            const name = String(p?.name ?? '').toLowerCase();
            const sku = String(p?.sku ?? '').toLowerCase();
            const barCode = String(p?.bar_code ?? '').toLowerCase();
            return name.includes(q) || sku.includes(q) || barCode.includes(q);
        });
    }, [currentOrder, cartFilterText]);

    const productsTotalCount = Array.isArray(products) ? products.length : 0;

    useEffect(() => {
        // Mobile parity: store selection is permission-based, not role-based.
        // If user can't access multiple stores, lock them to their assigned warehouse.
        if (!user) return;
        if (!canMultiStores) {
            if (user?.warehouse) {
                setWarehouse(user.warehouse);
            } else if (Array.isArray(warehouses) && warehouses.length > 0) {
                setWarehouse(warehouses[0]);
            }
        }
    }, [user, canMultiStores, warehouses]);

    /** Restore cart + reopen MoMo dialog from Pending MoMo payments. */
    useEffect(() => {
        if (resumeConsumedRef.current) return;
        const parked = consumeResumeParkedMomo();
        if (!parked?.transaction_ref) return;
        resumeConsumedRef.current = true;

        const snap = parked.pos_cart_snapshot || {};
        const lines = Array.isArray(snap.products)
            ? snap.products
            : Array.isArray(snap.currentOrder)
              ? snap.currentOrder
              : [];
        if (lines.length) {
            setCurrentOrder(
                lines.map((line: any) => ({
                    ...line,
                    order_quantity: Number(line.order_quantity ?? line.quantity) || 1
                })) as any
            );
        }
        if (snap.customer_name) setCustomer(String(snap.customer_name));
        if (snap.warehouse_id && Array.isArray(warehouses)) {
            const wh = warehouses.find((w: any) => String(w?.id) === String(snap.warehouse_id));
            if (wh) setWarehouse(wh);
        }

        const st = String(parked.status || '').toLowerCase();
        const paid = ['success', 'paid', 'completed'].includes(st);
        setResumeMomo({
            transactionRef: parked.transaction_ref,
            phone: parked.payment_number || undefined,
            provider: snap.provider || undefined,
            chargePaid: paid,
            statusText: paid
                ? 'Parked MoMo payment confirmed. Complete the sale.'
                : 'Resumed parked MoMo. Tap Check status when the customer confirms payment.'
        });
        setOpenPayment(true);
    }, [warehouses]);
    
	useEffect(() => {
		if (Array.isArray(customers_data)) {
			setBuyers(customers_data.map(customerLabel));
		}
	}, [customers_data]);

	const refreshCustomers = useCallback(
		async (options?: { notify?: boolean; blocking?: boolean }) => {
			const notify = options?.notify ?? false;
			const blocking = options?.blocking ?? false;
			if (blocking) setProcessing(true);
			try {
				const promise = store.store.dispatch(
					ContactsApi.endpoints.getContactsList.initiate(null, { forceRefetch: true })
				);
				const { data } = await promise;
				if (Array.isArray(data)) {
					dispatch(setCustomers(data));
					setBuyers(data.map(customerLabel));
					if (notify) toast.success('Customers data refreshed.');
				}
			} finally {
				if (blocking) setProcessing(false);
			}
		},
		[dispatch]
	);

	useEffect(() => {
		void refreshCustomers();
	}, [refreshCustomers]);

	const refreshCategories = useCallback(
		async (options?: { notify?: boolean; blocking?: boolean }) => {
			const notify = options?.notify ?? false;
			const blocking = options?.blocking ?? false;
			if (blocking) setProcessing(true);
			try {
				const promise = store.store.dispatch(
					ECommerceApi.endpoints.getProductCategories.initiate(null, { forceRefetch: true })
				);
				const { data } = await promise;
				if (Array.isArray(data)) {
					dispatch(setCategories(data));
					if (notify) toast.success('Categories data refreshed.');
				}
			} finally {
				if (blocking) setProcessing(false);
			}
		},
		[dispatch]
	);

	useEffect(() => {
		void refreshCategories();
	}, [refreshCategories]);

    const openHeldItems = () => {
        setOpenHeld(true);
    }

    const handleClose = (newValue?: string) => {
        setOpenHeld(false);
    
        if (newValue) {
          setSelectedValue(newValue);
        }
    };

    const handleChangeCategory = (catr) => {
        setCategory(catr);
    }

    const handleAddOrder = (prod: EcommerceProduct) => {
        // console.log('prd',prod);
        // console.log('user',user);
        // console.log('wh',warehouse);
        
        // Mobile parity: only users with multi-store permission must choose a store.
        if (canMultiStores && !warehouse) {
            toast.error('Please select store')
            return;
        }
        
        const resolvedWarehouseId =
            (canMultiStores ? warehouse?.id : (user as any)?.warehouse?.id) ??
            warehouse?.id ??
            null;

        if (!resolvedWarehouseId) {
            toast.error('Please select store')
            return;
        }

        const storesQuantities: any[] = Array.isArray((prod as any)?.stores_quantities) ? (prod as any).stores_quantities : [];
        const storeQtyMatch = storesQuantities.find((item) => String(item?.warehouse_id) === String(resolvedWarehouseId));
        const availableQtyRaw = storeQtyMatch?.quantity_available;
        const availableQty = Number(availableQtyRaw);

        const qtyStep = productQtyStep(prod as any);
        const minQty = Number((prod as any)?.min_order_qty) || qtyStep;

        // If store-level quantities exist, enforce them. Otherwise, fall back to general inventory.
        if (storesQuantities.length > 0) {
            if (!storeQtyMatch || !Number.isFinite(availableQty) || availableQty < minQty - 1e-9) {
                showStockNotice(
                    `${warehouse?.name || 'Selected store'} is out of stock for ${prod.name || 'this item'}.`
                );
                return;
            }
        } else {
            const inv = Number((prod as any)?.inventory ?? 0);
            if (!Number.isFinite(inv) || inv < minQty - 1e-9) {
                showStockNotice(`${prod.name || 'This item'} is totally out of stock.`);
                return;
            }
        }
        
        const y = currentOrder?.find(c=> c.id == prod.id);

        if(!y) {
            const x = currentOrder?.map(o=> o);
            x.unshift({
                ...prod,
                order_quantity: minQty,
                // Keep a per-store available quantity for safer increment checks.
                quantity_available:
                    storesQuantities.length > 0 ? availableQty : Number((prod as any)?.inventory ?? 0)
            })
            setCurrentOrder(x)
            return;
        }

        const nextQty = Math.round(((Number(y.order_quantity) || 0) + qtyStep) * 1000) / 1000;
        if (nextQty > Number(y.quantity_available) + 1e-9) {
            showStockNotice(
                `Not enough stock for ${y.name || 'this item'}. Available: ${formatQty(y.quantity_available)}.`
            );
            return;
        }
        const updated = { ...y, order_quantity: nextQty };
        const rest = currentOrder.filter((c) => c.id != prod.id);
        // Bring the touched line to the top of the cart.
        setCurrentOrder([updated, ...rest]);
    }

    const handleAddOrderRef = useRef(handleAddOrder);
    handleAddOrderRef.current = handleAddOrder;

    const catalogKeyboardBlocked =
        openPayment ||
        openConfirm ||
        openHeld ||
        stockNotice.open ||
        a4ReceiptPreview.open ||
        invoiceShare.open;

    /** Arrows move highlight (grid: ←→ by cell, ↑↓ by row); Enter adds (search stays focused). */
    const handleCatalogKeyDown = useCallback(
        (e: React.KeyboardEvent) => {
            if (catalogKeyboardBlocked) return;
            const list = filteredProductsRef.current;
            const len = list.length;
            if (!len) return;

            const isGrid = catalogViewRef.current === 'grid';
            const cols = Math.max(1, gridColumnCountRef.current);

            const move = (delta: number) => {
                e.preventDefault();
                setSelectedProductIndex((i) => {
                    const from = i < 0 ? 0 : i;
                    return Math.max(0, Math.min(from + delta, len - 1));
                });
            };

            if (e.key === 'ArrowRight') {
                if (!isGrid) return;
                move(1);
                return;
            }
            if (e.key === 'ArrowLeft') {
                if (!isGrid) return;
                move(-1);
                return;
            }
            if (e.key === 'ArrowDown') {
                move(isGrid ? cols : 1);
                return;
            }
            if (e.key === 'ArrowUp') {
                move(isGrid ? -cols : -1);
                return;
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                const idx = selectedProductIndexRef.current < 0 ? 0 : selectedProductIndexRef.current;
                const product = list[Math.min(idx, len - 1)];
                if (product) handleAddOrderRef.current(product);
            }
        },
        [catalogKeyboardBlocked]
    );

    const handleAddToHold = () => {
        const pl = { id: Date.now(), customer, currentOrder };
        dispatch(addHeldItem(pl));
        setCustomer(null);
        setCurrentOrder([]);
        setCartFilterText('');
    }

    const onHoldSelect = (itm) => {
        setCustomer(itm.customer);
        setCurrentOrder(itm.currentOrder);
        setCartFilterText('');
        setOpenHeld(false);
    }

    const cancelTransaction = () => {
        setCustomer(null);
        setCurrentOrder([]);
        setCartFilterText('');
    }

    const updateLocalProductsQuantity = (order_products) => {
        const wid = resolvedWarehouseId;
        const y = products.map((p) => {
            const line = order_products?.find((o) => o.id === p.id);
            if (!line) return p;
            const sold = Number(line.order_quantity) || 0;
            const next: any = {
                ...p,
                inventory: Math.max(0, (Number((p as any).inventory) || 0) - sold)
            };
            if (Array.isArray((p as any).stores_quantities) && wid != null) {
                next.stores_quantities = (p as any).stores_quantities.map((sq: any) => {
                    if (String(sq?.warehouse_id) !== String(wid)) return sq;
                    return {
                        ...sq,
                        quantity_available: Math.max(0, (Number(sq?.quantity_available) || 0) - sold)
                    };
                });
            }
            return next;
        });

        __setProducts(y);
        localStorage.setItem(_PRODUCTS_, JSON.stringify(y));
    };

    /** Force a fresh POS catalog from the API (stock/cost after a transaction). */
    const refreshPosCatalog = useCallback(async () => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
        const promise = store.store.dispatch(
            ECommerceApi.endpoints.getECommerceProductsWithPagination.initiate(
                { pageType: 'pos' },
                { forceRefetch: true }
            )
        );
        try {
            const { data, isSuccess } = await promise;
            if (isSuccess && Array.isArray(data)) {
                __setProducts(data);
                localStorage.setItem(_PRODUCTS_, JSON.stringify(data));
                return true;
            }
        } catch {
            /* keep optimistic/local quantities */
        } finally {
            promise.unsubscribe();
        }
        return false;
    }, []);

    // const handleUpdateQuantities = async () => {
    //     const promise = store.store.dispatch(ECommerceApi.endpoints.getInventories.initiate(null,{forceRefetch:true}));
    //     const { data } = await promise;    
            
    //     if(data && data.length > 0) {            
    //         dispatch(setProducts(data));
            
    //         localStorage.setItem(_PRODUCTS_,JSON.stringify(data));
    //         toast.success('Products data refreshed.');           
    //     }
    // }

    const handleMakeNewSale = (paymentData) => {
        const nowIso = new Date().toISOString();
        const id = Date.now();
        const orderTotal = currentOrder?.reduce(
            (pr, c) => pr + calcLineTotal(c.order_quantity, c.unit_price, c.alt_price, bulkDiscount),
            0
        );
        const orderDiscount = currentOrder?.reduce(
            (pr, c) => pr + lineDiscountAmount(c.order_quantity, c.unit_price, c.alt_price, bulkDiscount),
            0
        );
        const payKind = String(paymentData.paymentType || paymentData.payment_method || '').toLowerCase();
        const isMomoPay = payKind === 'momo' || payKind === 'mobile_money';
        const isCardPay = payKind === 'card';
        const paymentTypeCode = isCardPay ? 3 : isMomoPay ? 2 : 1;
        const registerCode = loadInvoiceNumberingConfig().registerCode;
        const payload = {
            id,
            total_amount: orderTotal,
            discount_amount: orderDiscount,
            invoice_number: allocateNextInvoiceNumber(),
            register_code: registerCode,
            current_status:1,
            customer_id: selectedCustomer?.id ?? walkInCustomer?.id ?? null,
            customer: selectedCustomer?.name || customer || walkInCustomer?.name || 'Walk-in',
            sale_date: new Date().toJSON(),
            products: currentOrder.map(o=> {return {
                id: o.id,
                quantity: o.order_quantity,
                unit_price: resolveSaleUnitPrice(o.order_quantity, o.unit_price, o.alt_price, bulkDiscount),
                name: o.name
            }}),
            notes: `Paid with ${paymentData.paymentType}${paymentData.store_credit_applied ? ` store credit ${paymentData.store_credit_applied}` : ''}${paymentData.transNumber ? (' '+paymentData.transNumber):''}${paymentData.payment_transaction_ref ? ` ref ${paymentData.payment_transaction_ref}` : ''}${paymentData.fee_amount ? ` (fee ${paymentData.fee_amount})` : ''}`,
            cashier: user.displayName,
            created_at: new Date().toJSON(),
            warehouse_id: warehouse?.id,
            payment_method: paymentData.payment_method || paymentData.paymentType,
            payment_number: paymentData.transNumber || paymentData.payment_number || null,
            payment_reference: paymentData.payment_transaction_ref || null,
            payment_transaction_ref: paymentData.payment_transaction_ref || null,
            payment_type: paymentTypeCode,
            amount_tendered: paymentData.amount_tendered ?? null,
            change_amount: paymentData.change_amount ?? null,
            amount_paid:
                paymentData.amount_paid != null
                    ? paymentData.amount_paid
                    : String(paymentData.paymentType || '').toLowerCase() === 'momo' ||
                        paymentData.payment_method === 'momo'
                      ? orderTotal
                      : orderTotal,
            store_credit_applied: paymentData.store_credit_applied ?? 0,
            payment_status: paymentData.payment_status ?? 1,
            company: {
                name: (user as any)?.company?.name || (user as any)?.companyName || 'Shopynn',
                organization: (user as any)?.company?.organization || '',
                address: (user as any)?.company?.address || '',
                phone: (user as any)?.company?.phone || '',
            }
        }

        const pendingRecord = {
            id,
            created_at: nowIso,
            attempts: 0,
            last_attempt_at: null,
            last_error_code: null,
            last_error_message: null,
            payload
        };

        const customerRow = selectedCustomer;
        const printerType = normalizeWarehousePrinterType(
            (warehouseRecordForPrinting as { printer_type?: string } | null)?.printer_type
        );

        const openInvoiceShare = (saleId?: string, opts?: { autoPrintThermal?: boolean }) => {
            setInvoiceShare({
                open: true,
                saleId,
                autoPrintThermal: Boolean(opts?.autoPrintThermal),
                order: {
                    ...payload,
                    id: saleId,
                    customer_email: (customerRow as { email?: string })?.email || '',
                    customer_phone: (customerRow as { phone?: string })?.phone || '',
                    warehouse: warehouse?.name || '',
                    payment_type: paymentTypeCode
                }
            });
        };

        /** After sale is saved: open invoice share; thermal auto-prints inside the dialog. */
        const afterSaleSaved = (saleId?: string) => {
            if (!loadShowInvoiceAfterSale()) {
                if (printerType === 'thermal') {
                    void sendThermalReceipt({
                        ...payload,
                        id: saleId,
                        warehouse: warehouse?.name || '',
                        payment_type: paymentTypeCode
                    }).then((result) => {
                        if (!result.ok) toast.error(result.message);
                    });
                }
                return;
            }
            openInvoiceShare(saleId, { autoPrintThermal: printerType === 'thermal' });
            if (printerType === 'a4' && isMobile) {
                toast(
                    'A4 invoice preview and print are available on a desktop browser. Open New Sale there to print this receipt. Your sale is complete.',
                    { duration: 6000 }
                );
            }
        };

        //check if internet available, post
        if (!navigator.onLine && (isMomoPay || isCardPay)) {
            toast.error(
                isCardPay
                    ? 'Card needs network. Use cash or store credit while offline, or reconnect.'
                    : 'MoMo needs network. Use cash or store credit while offline, or reconnect.'
            );
            return;
        }

        const clearCartAfterSale = () => {
            updateLocalProductsQuantity(currentOrder);
            setCustomer(null);
            setCurrentOrder([]);
            setCartFilterText('');
        };

        const showSaleHardFailure = (err: any) => {
            dispatch(removeItem({ id }));
            if (isInsufficientStockError(err)) {
                const items = getInsufficientStockItems(err);
                showStockNotice(
                    formatInsufficientStockMessage(items, getSaleApiErrorMessage(err)),
                    items.length > 1 ? 'Not enough stock for several items' : 'Not enough stock'
                );
                return;
            }
            showStockNotice(getSaleApiErrorMessage(err), 'Could not complete sale');
        };

        // Pending-first: queue locally, then upload when online.
        dispatch(addItem(pendingRecord));

        if (navigator.onLine) {
            setProcessing(true);
            createSale(payload)
                .then((res) => {
                    if ('error' in res && res.error) {
                        const err = res.error as any;
                        const message = getSaleApiErrorMessage(err);
                        if (isNonRetryableSaleError(err) || String(message).toLowerCase().includes('mismatch')) {
                            showSaleHardFailure(err);
                            return;
                        }
                        toast.error(message || 'Sale could not be uploaded. Saved to pending sales.');
                        clearCartAfterSale();
                        afterSaleSaved();
                        return;
                    }
                    if (res.data) {
                        dispatch(removeItem({ id }));
                        toast.success('Sale uploaded successfully.');
                        const saleId = (res.data as { id?: string })?.id;
                        clearCartAfterSale();
                        afterSaleSaved(saleId);
                        void refreshPosCatalog();
                    } else {
                        toast.success('Record saved in pending sales.');
                        clearCartAfterSale();
                        afterSaleSaved();
                    }
                })
                .catch((err) => {
                    const message = getSaleApiErrorMessage(err);
                    if (isNonRetryableSaleError(err) || String(message).toLowerCase().includes('mismatch')) {
                        showSaleHardFailure(err);
                        return;
                    }
                    toast.error(message || 'Sale could not be uploaded. Saved to pending sales.');
                    clearCartAfterSale();
                    afterSaleSaved();
                })
                .finally(() => setProcessing(false));
            return;
        }

        toast.success('Offline — sale queued. It will sync when you reconnect.');
        clearCartAfterSale();
        afterSaleSaved();
    }

    const handleRefreshProducts = async () => {
        setProcessing(true);
        try {
            const promise = store.store.dispatch(
                ECommerceApi.endpoints.getECommerceProductsWithPagination.initiate(
                    { pageType: 'pos' },
                    { forceRefetch: true }
                )
            );
            const { data, error, isError, isSuccess } = await promise;
            promise.unsubscribe();

            if (isError || error || !isSuccess || !Array.isArray(data)) {
                toast.error('Could not refresh products. Check your connection and try again.');
                return;
            }

            __setProducts(data);
            localStorage.setItem(_PRODUCTS_, JSON.stringify(data));
            toast.success(
                data.length ? 'Products data refreshed.' : 'Product list is empty.'
            );
        } catch {
            toast.error('Could not refresh products. Check your connection and try again.');
        } finally {
            setProcessing(false);
        }
    }

    const handleRefreshCategories = () => void refreshCategories({ notify: true, blocking: true });

    const handleRefreshCustomers = () => void refreshCustomers({ notify: true, blocking: true });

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
            {processing && (
                <div style={{position:'absolute',top:0,left:0,right:0,bottom:0,backgroundColor:'rgba(0,0,0,.5)',zIndex:99}}>
                    <FuseLoading />
                </div>
            )}
			<div
				className="w-full h-full min-h-0 flex flex-1 flex-col md:flex-row p-2 md:p-4 gap-2 md:gap-4"
				data-tour="sales-shell"
			>
				{isNarrow ? (
					<Paper className="shrink-0 px-1" elevation={0} sx={{ borderBottom: 1, borderColor: 'divider' }}>
						<Tabs
							value={mobilePane}
							onChange={(_e, value: 'products' | 'cart') => setMobilePane(value)}
							variant="fullWidth"
							aria-label="Sale products and cart"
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
										<span className="pr-2">Cart</span>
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
					data-tour="sales-product-search"
				>
					<PosShiftBar
						warehouseId={resolvedWarehouseId != null ? String(resolvedWarehouseId) : null}
						warehouseName={
							warehouseRecordForPrinting?.name ||
							warehouse?.name ||
							(user as { warehouse?: { name?: string } })?.warehouse?.name
						}
					/>
                    <div className='flex w-full pb-2 flex-col sm:flex-row items-stretch sm:items-center gap-3 justify-between'>
                        <Autocomplete
                            className="min-w-0 flex-1"
                            fullWidth
                            freeSolo
                            options={buyers}
                            value={customer as string}
                            onChange={(event, newValue) => {
                                setCustomer(newValue)
                            }}
                            renderInput={(params) => (
                                <TextField
                                    {...params}
                                    placeholder="Search customers..."
                                    label="Customer"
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

                        {hasPermissionCodes(user, 'stores.multi_access') && (
                            <Autocomplete
                                disabled={currentOrder.length > 0}
                                className="min-w-0 flex-1"
                                fullWidth
                                options={warehouses || []}
                                value={warehouse}
                                getOptionLabel={(option: any) => option?.name || ''}
                                onChange={(event, newValue) => {
                                    setWarehouse(newValue)
                                }}
                                renderInput={(params) => (
                                    <TextField
                                        {...params}
                                        placeholder="Select store"
                                        label="Store"
                                        variant="outlined"
                                        InputLabelProps={{ shrink: true }}
                                        sx={{
                                            "& .MuiOutlinedInput-input": {
                                                height: 5,
                                            },
                                        }}
                                    />
                                )}
                            />
                        )}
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
                                autoFocus
                                value={filterText}
                                onChange={(event) => {
                                    setFilterText(event.target.value);
                                }}
                                onKeyDown={handleCatalogKeyDown}
                                inputProps={{
                                    'aria-label': 'Search products',
                                    'aria-controls': 'pos-product-catalog',
                                    'aria-activedescendant':
                                        selectedProductIndex >= 0
                                            ? `pos-product-${selectedProductIndex}`
                                            : undefined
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
                        <div className="flex shrink-0 items-center gap-0.5">
                            <Tooltip title="Refresh products" placement="top">
                                <IconButton
                                    size="small"
                                    onClick={handleRefreshProducts}
                                    aria-label="Refresh products"
                                    sx={{
                                        color: 'text.secondary',
                                        border: 1,
                                        borderColor: 'divider',
                                        borderRadius: 1,
                                        width: 36,
                                        height: 36,
                                        minWidth: 36,
                                        minHeight: 36,
                                        p: 0,
                                        boxSizing: 'border-box',
                                        '&:hover': { bgcolor: 'action.hover', borderColor: 'action.disabled' }
                                    }}
                                >
                                    <FuseSvgIcon size={18}>heroicons-outline:cube</FuseSvgIcon>
                                </IconButton>
                            </Tooltip>
                            <Tooltip title="Refresh customers" placement="top">
                                <IconButton
                                    size="small"
                                    onClick={handleRefreshCustomers}
                                    aria-label="Refresh customers"
                                    sx={{
                                        color: 'text.secondary',
                                        border: 1,
                                        borderColor: 'divider',
                                        borderRadius: 1,
                                        width: 36,
                                        height: 36,
                                        minWidth: 36,
                                        minHeight: 36,
                                        p: 0,
                                        boxSizing: 'border-box',
                                        '&:hover': { bgcolor: 'action.hover', borderColor: 'action.disabled' }
                                    }}
                                >
                                    <FuseSvgIcon size={18}>heroicons-outline:user-group</FuseSvgIcon>
                                </IconButton>
                            </Tooltip>
                            <Tooltip title="Refresh categories" placement="top">
                                <IconButton
                                    size="small"
                                    onClick={handleRefreshCategories}
                                    aria-label="Refresh categories"
                                    sx={{
                                        color: 'text.secondary',
                                        border: 1,
                                        borderColor: 'divider',
                                        borderRadius: 1,
                                        width: 36,
                                        height: 36,
                                        minWidth: 36,
                                        minHeight: 36,
                                        p: 0,
                                        boxSizing: 'border-box',
                                        '&:hover': { bgcolor: 'action.hover', borderColor: 'action.disabled' }
                                    }}
                                >
                                    <FuseSvgIcon size={18}>heroicons-outline:tag</FuseSvgIcon>
                                </IconButton>
                            </Tooltip>
                        </div>
                    </div>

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

                    <Box className="my-2 flex items-center justify-between gap-2">
                        <Typography className="text-sm tracking-tight">
                            Products (
                            {isLoading && productsTotalCount === 0
                                ? '…'
                                : filteredProducts.length === productsTotalCount
                                    ? filteredProducts.length
                                    : `${filteredProducts.length} / ${productsTotalCount}`}
                            )
                        </Typography>
                        <Box className="flex items-center gap-1">
                            <PosCatalogSortButton
                                value={catalogSort}
                                onChange={setCatalogSort}
                            />
                            <PosCatalogViewToggle
                                value={catalogView}
                                onChange={setCatalogView}
                            />
                        </Box>
                    </Box>

                    <Paper
                        id="pos-product-catalog"
                        ref={catalogScrollRef}
                        className="w-full mt-1 overflow-y-auto overflow-x-hidden flex-1 min-h-0"
                        tabIndex={-1}
                        onKeyDown={handleCatalogKeyDown}
                        role="listbox"
                        aria-label="Products"
                        sx={{
                            ...(catalogView === 'grid'
                                ? {
                                        p: 1,
                                        display: 'grid',
                                        gridTemplateColumns: {
                                            xs: 'repeat(2, minmax(0, 1fr))',
                                            sm: 'repeat(3, minmax(0, 1fr))',
                                            md: 'repeat(4, minmax(0, 1fr))',
                                            lg: 'repeat(6, minmax(0, 1fr))',
                                            xl: 'repeat(6, minmax(0, 1fr))'
                                        },
                                        gap: 1,
                                        alignContent: 'start'
                                    }
                                : {
                                        p: 0,
                                        display: 'block'
                                    }),
                            bgcolor: 'background.paper',
                            outline: 'none'
                        }}
                    >
                        {isLoading && filteredProducts.length === 0 && products.length === 0
                            ? catalogView === 'grid'
                                ? Array.from({ length: 12 }).map((_, i) => (
                                        <Box
                                            key={`pos-skel-${i}`}
                                            sx={(theme) => ({
                                                p: 1,
                                                borderRadius: 2,
                                                border: `1px solid ${theme.palette.divider}`,
                                                backgroundColor: theme.palette.background.paper
                                            })}
                                        >
                                            <Skeleton
                                                variant="rounded"
                                                sx={{ width: '100%', height: { xs: 88, sm: 96, md: 104 } }}
                                            />
                                            <Skeleton variant="text" sx={{ mt: 1, width: '90%' }} />
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
                                                <Skeleton variant="text" width={32} />
                                                <Skeleton variant="text" width={64} />
                                            </Box>
                                        </Box>
                                    ))
                                : Array.from({ length: 10 }).map((_, i) => (
                                        <Box
                                            key={`pos-list-skel-${i}`}
                                            sx={{ display: 'flex', gap: 1.25, px: 1.25, py: 1 }}
                                        >
                                            <Skeleton variant="text" sx={{ flex: 1 }} />
                                            <Skeleton variant="text" width={36} />
                                            <Skeleton variant="text" width={72} />
                                        </Box>
                                    ))
                            : null}
                        {filteredProducts.map((product, i) =>
                            catalogView === 'list' ? (
                                <Box
                                    key={product.id ?? i}
                                    id={`pos-product-${i}`}
                                    data-pos-index={i}
                                    role="option"
                                    aria-selected={selectedProductIndex === i}
                                >
                                    <PosProductListRow
                                        name={product.name}
                                        quantity={getPosProductDisplayQty(product, resolvedWarehouseId)}
                                        price={Number(product.unit_price) || 0}
                                        minimumStockLevel={getPosProductMinStock(product, resolvedWarehouseId)}
                                        selected={selectedProductIndex === i}
                                        onClick={() => {
                                            setSelectedProductIndex(i);
                                            handleAddOrder(product);
                                        }}
                                    />
                                </Box>
                            ) : (
                                <Box
                                    key={product.id ?? i}
                                    id={`pos-product-${i}`}
                                    data-pos-index={i}
                                    role="option"
                                    aria-selected={selectedProductIndex === i}
                                    sx={{ minWidth: 0, height: '100%' }}
                                >
                                    <PosProductTile
                                        name={product.name}
                                        thumbnail={product.thumbnail}
                                        quantity={getPosProductDisplayQty(product, resolvedWarehouseId)}
                                        price={Number(product.unit_price) || 0}
                                        minimumStockLevel={getPosProductMinStock(product, resolvedWarehouseId)}
                                        selected={selectedProductIndex === i}
                                        onClick={() => {
                                            setSelectedProductIndex(i);
                                            handleAddOrder(product);
                                        }}
                                    />
                                </Box>
                            )
                        )}

                        {!isLoading && filteredProducts.length === 0 && (
                            <Box
                                className="col-span-full flex min-h-[min(280px,40vh)] flex-col items-center justify-center gap-1 px-6 py-10 text-center"
                                sx={(theme) => ({
                                    border: `1px dashed ${theme.palette.divider}`,
                                    borderRadius: 2,
                                    bgcolor: theme.palette.mode === 'dark' ? 'action.hover' : 'grey.50',
                                    ...(catalogView === 'list' ? { m: 1 } : null)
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
                                    {filterText.trim() ? 'No matching products' : 'No products here'}
                                </Typography>
                                <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 340 }}>
                                    {filterText.trim()
                                        ? 'Adjust your search or clear the box to see products in this category.'
                                        : 'Pick another category, or use the refresh button above to reload the catalog.'}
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
					data-tour="sales-cart"
				>
                    <div className='flex justify-between items-center gap-2'>
                        <Typography variant="h6" className="font-semibold shrink-0">
                            Current Order
                        </Typography>
                        <Tooltip title={heldCount ? `Held sales (${heldCount})` : 'Held sales'}>
                            <IconButton
                                size="small"
                                onClick={openHeldItems}
                                aria-label="Open held sales"
                                sx={{
                                    border: 1,
                                    borderColor: 'divider',
                                    borderRadius: 1,
                                    width: 36,
                                    height: 36
                                }}
                            >
                                <Badge
                                    color="primary"
                                    badgeContent={heldCount}
                                    invisible={heldCount === 0}
                                    overlap="circular"
                                >
                                    <FuseSvgIcon size={18} color="action">
                                        heroicons-outline:pause
                                    </FuseSvgIcon>
                                </Badge>
                            </IconButton>
                        </Tooltip>
                    </div>

                    <Paper className="flex h-9 w-full items-center rounded-md shadow-none border border-solid mb-1 mt-2 px-1.5" sx={{ borderColor: 'divider' }}>
                        <FuseSvgIcon size={16} color="action" className="mx-1 shrink-0">
                            heroicons-outline:magnifying-glass
                        </FuseSvgIcon>
                        <Input
                            placeholder="Filter cart…"
                            disableUnderline
                            fullWidth
                            value={cartFilterText}
                            onChange={(event) => setCartFilterText(event.target.value)}
                            inputProps={{ 'aria-label': 'Filter current order' }}
                            sx={{ fontSize: 13 }}
                        />
                        {cartFilterText ? (
                            <IconButton
                                size="small"
                                aria-label="Clear cart filter"
                                onClick={() => setCartFilterText('')}
                            >
                                <FuseSvgIcon size={14}>heroicons-outline:x-mark</FuseSvgIcon>
                            </IconButton>
                        ) : null}
                    </Paper>

                    <div ref={contentRef} className='grow-1 flex flex-col min-h-0 flex-1'>
                        <div className='grow-1 overflow-y-auto flex-1 min-h-[180px]'>
                            {filteredCurrentOrder?.map((product,i)=> (
                                <div className='flex mb-3 items-center py-2 pr-2' key={product.id ?? i}>
                                    <span
                                        className='cursor-pointer' 
                                        onClick={()=> {
                                            const co = currentOrder?.length > 0 ? currentOrder?.filter(o=> o.id != product.id) : [];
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
                                    <div className='ml-2 flex-1 min-w-0'>
                                        <Typography variant="body2" className="mb-1 line-clamp-2">
                                            {product.name}
                                        </Typography>
                                        <Typography variant="caption" color="text.secondary">
                                            x{product.order_quantity}
                                            {productAllowsFractional(product as any)
                                                ? ` ${productUnitLabel(product as any)}`
                                                : ''}{' '}
                                            (GHS{' '}
                                            {resolveSaleUnitPrice(
                                                product.order_quantity,
                                                product.unit_price,
                                                product.alt_price,
                                                bulkDiscount
                                            )}
                                            {productAllowsFractional(product as any)
                                                ? ` / ${productUnitLabel(product as any)}`
                                                : ''}
                                            )
                                        </Typography>
                                        <div className='flex flex-1 justify-between items-center gap-2 mt-1'>
                                            <Typography variant="body2" className="font-semibold">
                                                GHS{' '}
                                                {Number(
                                                    calcLineTotal(
                                                        product.order_quantity,
                                                        product.unit_price,
                                                        product.alt_price,
                                                        bulkDiscount
                                                    )
                                                ).toFixed(2)}
                                            </Typography>
                                            <TextField
                                                size="small"
                                                type="number"
                                                value={product.order_quantity}
                                                inputProps={{
                                                    min: 0,
                                                    step: productQtyStep(product as any),
                                                    'aria-label': `Quantity for ${product.name}`
                                                }}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    if (val.length >= 12) return;
                                                    const fractional = productAllowsFractional(product as any);
                                                    const qtyPattern = fractional ? /^\d*\.?\d*$/ : /^\d+$/;
                                                    if (val === '' || !qtyPattern.test(val)) {
                                                        setCurrentOrder(
                                                            currentOrder.map((p) =>
                                                                p.id == product.id
                                                                    ? { ...p, order_quantity: '' }
                                                                    : p
                                                            )
                                                        );
                                                        return;
                                                    }
                                                    if (val === '.' || val.endsWith('.')) {
                                                        setCurrentOrder(
                                                            currentOrder.map((p) =>
                                                                p.id == product.id
                                                                    ? { ...p, order_quantity: val as any }
                                                                    : p
                                                            )
                                                        );
                                                        return;
                                                    }
                                                    if (Number(val) > Number(product.quantity_available)) {
                                                        showStockNotice(
                                                            `Not enough stock for ${product.name || 'this item'}. Available: ${formatQty(product.quantity_available)}.`
                                                        );
                                                        return;
                                                    }
                                                    setCurrentOrder(
                                                        currentOrder.map((p) =>
                                                            p.id == product.id
                                                                ? { ...p, order_quantity: Number(val) }
                                                                : p
                                                        )
                                                    );
                                                }}
                                                sx={{ width: 88 }}
                                            />
                                        </div>
                                    </div>
                                </div>
                            ))}
                            {currentOrder.length > 0 && filteredCurrentOrder.length === 0 && (
                                <Typography variant="body2" color="text.secondary" className="px-1 py-4 text-center">
                                    No cart lines match “{cartFilterText.trim()}”.
                                </Typography>
                            )}
                        </div>
                        <Box
                            className="p-3 my-2 space-y-2"
                            sx={{ bgcolor: 'action.hover', borderRadius: 1 }}
                        >
                            <div className="flex justify-between">
                                <Typography variant="body2">Subtotal</Typography>
                                <Typography variant="body2">
                                    GHS{' '}
                                    {Number(
                                        currentOrder?.reduce(
                                            (pr, c) => pr + c.order_quantity * c.unit_price,
                                            0
                                        )
                                    ).toFixed(2)}
                                </Typography>
                            </div>
                            <div className="flex justify-between">
                                <Typography variant="body2">Discount</Typography>
                                <Typography variant="body2">
                                    GHS{' '}
                                    {Number(
                                        currentOrder?.reduce(
                                            (pr, c) =>
                                                pr +
                                                lineDiscountAmount(
                                                    c.order_quantity,
                                                    c.unit_price,
                                                    c.alt_price,
                                                    bulkDiscount
                                                ),
                                            0
                                        )
                                    ).toFixed(2)}
                                </Typography>
                            </div>
                            <div className="flex justify-between">
                                <Typography variant="body2">Items</Typography>
                                <Typography variant="body2">{currentOrder.length}</Typography>
                            </div>
                            <div className="flex justify-between pt-1 border-t border-divider">
                                <Typography variant="subtitle2" className="font-semibold">
                                    Total
                                </Typography>
                                <Typography variant="subtitle2" className="font-semibold">
                                    GHS{' '}
                                    {Number(
                                        currentOrder?.reduce(
                                            (pr, c) =>
                                                pr +
                                                calcLineTotal(
                                                    c.order_quantity,
                                                    c.unit_price,
                                                    c.alt_price,
                                                    bulkDiscount
                                                ),
                                            0
                                        )
                                    ).toFixed(2)}
                                </Typography>
                            </div>
                        </Box>
                        <Button
                            className="my-2"
                            variant="contained"
                            color="secondary"
                            disabled={currentOrder.length == 0}
                            onClick={()=> {
                                const missingQty = currentOrder.filter((prod) => !prod.order_quantity);
                                if (missingQty.length) {
                                    showStockNotice(
                                        missingQty.length === 1
                                            ? `No quantity set for: ${missingQty[0].name}`
                                            : `No quantity set for ${missingQty.length} items:\n${missingQty
                                                    .map((p) => `• ${p.name}`)
                                                    .join('\n')}`,
                                        'Check quantities'
                                    );
                                    return;
                                }
                                const shortItems = currentOrder
                                    .filter((prod) => {
                                        const available = Number(prod.quantity_available);
                                        const needed = Number(prod.order_quantity) || 0;
                                        return Number.isFinite(available) && needed > available;
                                    })
                                    .map((prod) => ({
                                        name: prod.name,
                                        available: Number(prod.quantity_available),
                                        needed: Number(prod.order_quantity) || 0
                                    }));
                                if (shortItems.length) {
                                    showStockNotice(
                                        formatInsufficientStockMessage(shortItems),
                                        shortItems.length > 1
                                            ? 'Not enough stock for several items'
                                            : 'Not enough stock'
                                    );
                                    return;
                                }
                                setOpenPayment(true);
                            }}
                            size={isMobile ? 'small' : 'medium'}
                        >
                            <span className="mx-1 sm:mx-2">Proceed</span>
                        </Button>
                        <div className="flex justify-between gap-2">
                            <Button
                                size="small"
                                disabled={currentOrder.length === 0}
                                onClick={() => setOpenConfirm(true)}
                            >
                                Hold
                            </Button>
                            <Button
                                size="small"
                                color="inherit"
                                disabled={currentOrder.length === 0}
                                onClick={cancelTransaction}
                            >
                                Cancel
                            </Button>
                        </div>
                    </div>
                </Paper>
                <SelectHeldSale
                    id="ringtone-menu"
                    keepMounted
                    open={openHeld}
                    onClose={handleClose}
                    value={selectedValue}
                    onHoldSelect={onHoldSelect}
                />

                <ConfirmDialog
                    open={openConfirm}
                    handleClose={(c)=> {
                        if(c) {handleAddToHold()}

                        setOpenConfirm(false);
                    }}
                    leftText='No'
                    message='Do you want to hold this sale for later use?'
                    rightText='Yes'
                    title='Confirm Hold'
                />

                <StockNoticeDialog
                    open={stockNotice.open}
                    title={stockNotice.title}
                    message={stockNotice.message}
                    onClose={() => setStockNotice((prev) => ({ ...prev, open: false }))}
                />

                <PaymentDialog
                    open={openPayment}
                    saleTotal={
                        currentOrder?.reduce(
                            (pr, c) => pr + calcLineTotal(c.order_quantity, c.unit_price, c.alt_price, bulkDiscount),
                            0
                        ) || 0
                    }
                    customerId={creditCustomerId}
                    availableStoreCredit={creditCustomerId ? Number(selectedCustomer?.store_credit_balance) || 0 : 0}
                    printerType={(warehouseRecordForPrinting as { printer_type?: string } | null)?.printer_type}
                    resumeMomo={resumeMomo}
                    getCartSnapshot={(): PosCartSnapshot | null => {
                        if (!currentOrder?.length) return null;
                        return {
                            warehouse_id: warehouse?.id || null,
                            warehouse_name: warehouse?.name || null,
                            customer_id: selectedCustomer?.id || null,
                            customer_name: selectedCustomer?.name || customer || null,
                            products: currentOrder.map((o: any) => ({ ...o })),
                            bulk_discount: bulkDiscount
                        };
                    }}
                    handleClose={(response)=> { 
                        if (response && (response as { parked?: boolean }).parked) {
                            setCustomer(null);
                            setCurrentOrder([]);
                            setCartFilterText('');
                            setResumeMomo(null);
                            toast.success('MoMo payment parked. Serve the next customer — finish later from Pending MoMo.');
                        } else if(response) {
                            handleMakeNewSale(response)
                            setResumeMomo(null);
                        } else {
                            setResumeMomo(null);
                        }
                        setOpenPayment(false)
                    }}
                />

                <A4ReceiptPreviewDialog
                    open={a4ReceiptPreview.open}
                    onClose={() => setA4ReceiptPreview({ open: false, payload: null })}
                    payload={a4ReceiptPreview.payload}
                    storeName={(warehouseRecordForPrinting as { name?: string } | null)?.name}
                />

                <SaleInvoiceDialog
                    open={invoiceShare.open}
                    onClose={() => setInvoiceShare({ open: false, order: null })}
                    order={invoiceShare.order}
                    saleId={invoiceShare.saleId}
                    autoPrintThermal={invoiceShare.autoPrintThermal}
                    printerType={(warehouseRecordForPrinting as { printer_type?: string } | null)?.printer_type}
                />
			</div>
		</>
	);
}

export default NewSale;