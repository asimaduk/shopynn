'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
	Alert,
	Box,
	Button,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	Stack,
	TextField,
	Typography
} from '@mui/material';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import { hasPermissionCodes } from '@auth/permissions';
import useUser from '@auth/useUser';
import VasStatusPill from 'src/components/VasStatusPill';
import { getPrintAgentPrintUrl, loadPrintAgentConfig, printAgentFetch, printAgentHeaders } from '@/utils/printAgent';
import { formatVasServiceLabel, getVasCategoryMeta, getVasServiceBrand } from '@/utils/vasBrands';

/** Digits only while typing — do not pad leading 0 on every keystroke. */
function ghanaPhoneDigitsOnly(raw: string) {
	return String(raw || '').replace(/\D/g, '').slice(0, 10);
}

/** Full normalize for blur/submit. */
function normalizeGhanaMobile(raw: string) {
	let digits = String(raw || '').replace(/\D/g, '');
	if (digits.startsWith('233') && digits.length >= 12) {
		digits = `0${digits.slice(3)}`;
	} else if (digits.length === 9 && !digits.startsWith('0')) {
		digits = `0${digits}`;
	}
	return digits.slice(0, 10);
}

function isValidGhanaMobile(raw: string) {
	return /^0\d{9}$/.test(normalizeGhanaMobile(raw));
}
import {
	useCreateVasDepositRequestMutation,
	useGetVasCatalogQuery,
	useGetVasWalletQuery,
	useLazyGetVasTransactionQuery,
	useLazyInquireVasQuery,
	useLazyListVasBundlesQuery,
	useListVasTransactionsQuery,
	useRefreshVasTransactionStatusMutation,
	useVendVasMutation,
	type VasBundle,
	type VasInquiryOption,
	type VasInquiryResult,
	type VasService,
	type VasTransaction
} from '../vas/VasApi';

type Props = {
	companyName?: string;
	canThermalPrint?: boolean;
};

function money(n: number | string | undefined) {
	const v = Number(n);
	return Number.isFinite(v) ? v.toFixed(2) : '0.00';
}

function formatTxTime(iso?: string | null) {
	if (!iso) return '';
	const d = new Date(iso);
	if (!Number.isFinite(d.getTime())) return '';
	const diffSec = Math.round((Date.now() - d.getTime()) / 1000);
	if (diffSec < 45) return 'Just now';
	if (diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))}m ago`;
	if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
	return d.toLocaleString('en-GB', {
		day: '2-digit',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit'
	});
}

function formatTxTimestamp(iso?: string | null) {
	if (!iso) return '—';
	const d = new Date(iso);
	if (!Number.isFinite(d.getTime())) return '—';
	return d.toLocaleString('en-GB', {
		day: '2-digit',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit'
	});
}

function tokenCopyValue(tx?: VasTransaction | null) {
	const raw = String(tx?.token || '').replace(/\D/g, '');
	if (raw) return raw;
	return String(tx?.token_formatted || '').replace(/\D/g, '');
}

/**
 * ECG: show meter only (phone lives on Customer).
 * Water: meter (phone) when both exist.
 * Else: phone / account destination.
 */
function formatVasDestination(tx?: VasTransaction | null) {
	const dest = String(tx?.destination || '').trim();
	const meter = String(tx?.bundle_code || '').trim();
	const code = String(tx?.service_code || '').toUpperCase();
	if (code === 'ECG' && meter) return meter;
	if (code === 'GHANA_WATER' && meter && dest && meter !== dest) return `${meter} (${dest})`;
	return dest || '—';
}

/** Hubtel inquiry keys like amountDue → Amount Due */
function formatInquiryLabel(label?: string | null) {
	const raw = String(label || '').trim();
	if (!raw) return '';
	return raw
		.replace(/[_-]+/g, ' ')
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/\s+/g, ' ')
		.toLowerCase()
		.replace(/\b\w/g, (c) => c.toUpperCase());
}

function BrandMark({
	brand,
	size = 32
}: {
	brand: ReturnType<typeof getVasServiceBrand>;
	size?: number;
}) {
	if (brand.logoSrc) {
		return (
			<img
				src={brand.logoSrc}
				alt={brand.short}
				width={size}
				height={size}
				className="rounded-lg object-contain"
				style={{ width: size, height: size }}
			/>
		);
	}
	return (
		<Box
			className="flex items-center justify-center rounded-lg"
			sx={{
				width: size,
				height: size,
				backgroundColor: brand.color,
				color: brand.text || '#fff'
			}}
		>
			<FuseSvgIcon size={Math.round(size * 0.5)}>{brand.icon || 'heroicons-outline:bolt'}</FuseSvgIcon>
		</Box>
	);
}

export default function QuickVendPanel({ companyName, canThermalPrint }: Props) {
	const { data: user } = useUser();
	const canVend = hasPermissionCodes(user, 'vas.vend');
	const canDeposit = hasPermissionCodes(user, 'vas.wallet.deposit');

	const { data: catalog, isLoading: catalogLoading } = useGetVasCatalogQuery(undefined, {
		skip: !canVend
	});
	const { data: wallet, refetch: refetchWallet } = useGetVasWalletQuery(undefined, {
		skip: !hasPermissionCodes(user, 'vas.wallet.view')
	});
	const { data: recentPage, refetch: refetchTx } = useListVasTransactionsQuery(
		{ limit: 8 },
		{ skip: !hasPermissionCodes(user, 'vas.wallet.view') }
	);
	const recentTx = recentPage?.items || [];
	const canViewAllTx = hasPermissionCodes(user, 'vas.wallet.view');

	const [inquireVas, inquireState] = useLazyInquireVasQuery();
	const [listBundles, bundlesState] = useLazyListVasBundlesQuery();
	const [fetchTxDetail] = useLazyGetVasTransactionQuery();
	const [vendVas, vendState] = useVendVasMutation();
	const [refreshStatus, refreshState] = useRefreshVasTransactionStatusMutation();
	const [createDeposit, depositState] = useCreateVasDepositRequestMutation();

	const [category, setCategory] = useState('airtime');
	const [serviceCode, setServiceCode] = useState('');
	const [destination, setDestination] = useState('');
	const [inquiryMobile, setInquiryMobile] = useState('');
	const [customerName, setCustomerName] = useState('');
	const [amount, setAmount] = useState('');
	const [bundles, setBundles] = useState<VasBundle[]>([]);
	const [bundle, setBundle] = useState<VasBundle | null>(null);
	const [inquiry, setInquiry] = useState<VasInquiryResult | null>(null);
	const [inquiryConfirmed, setInquiryConfirmed] = useState(false);
	const [selectedOption, setSelectedOption] = useState<VasInquiryOption | null>(null);
	const [sessionId, setSessionId] = useState<string | null>(null);
	const [minAmount, setMinAmount] = useState<number | null>(null);
	const [activeTx, setActiveTx] = useState<VasTransaction | null>(null);
	const [ecgStatusModalOpen, setEcgStatusModalOpen] = useState(false);
	const [detailTx, setDetailTx] = useState<VasTransaction | null>(null);
	const [depositAmount, setDepositAmount] = useState('');
	const [depositNote, setDepositNote] = useState('');
	const [showDeposit, setShowDeposit] = useState(false);
	const [vendConfirm, setVendConfirm] = useState<{
		serviceLabel: string;
		destination: string;
		destinationLabel: string;
		amount: number;
		customerName?: string;
		meter?: string;
		bundleDisplay?: string;
		payload: {
			service_code: string;
			destination: string;
			amount: number;
			bundle_code?: string;
			bundle_display?: string;
			customer_name?: string;
			session_id?: string;
			min_amount?: number;
		};
	} | null>(null);

	const services = useMemo(() => {
		const list = catalog?.services || [];
		return list.filter((s) => s.category === category);
	}, [catalog, category]);

	const selectedService: VasService | undefined = useMemo(
		() => (catalog?.services || []).find((s) => s.code === serviceCode),
		[catalog, serviceCode]
	);
	const selectedBrand = useMemo(() => getVasServiceBrand(serviceCode), [serviceCode]);
	const categoryMeta = useMemo(() => getVasCategoryMeta(category), [category]);
	const accent = selectedBrand.color;

	useEffect(() => {
		if (services.length && !services.some((s) => s.code === serviceCode)) {
			setServiceCode(services[0].code);
		}
	}, [services, serviceCode]);

	const resetInquiryState = useCallback(() => {
		setCustomerName('');
		setBundles([]);
		setBundle(null);
		setAmount('');
		setInquiry(null);
		setInquiryConfirmed(false);
		setSelectedOption(null);
		setSessionId(null);
		setMinAmount(null);
	}, []);

	const clearVendInputs = useCallback(() => {
		setDestination('');
		setInquiryMobile('');
		resetInquiryState();
	}, [resetInquiryState]);

	const selectCategory = useCallback(
		(code: string) => {
			if (code === category) return;
			setCategory(code);
			clearVendInputs();
		},
		[category, clearVendInputs]
	);

	const closeDepositModal = useCallback(() => {
		setShowDeposit(false);
		setDepositAmount('');
		setDepositNote('');
	}, []);

	useEffect(() => {
		resetInquiryState();
		setInquiryMobile('');
	}, [serviceCode, resetInquiryState]);

	useEffect(() => {
		if (inquiryConfirmed || inquiry) {
			setInquiry(null);
			setInquiryConfirmed(false);
			setSelectedOption(null);
			setSessionId(null);
			setMinAmount(null);
			setCustomerName('');
			setAmount('');
			setBundle(null);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [destination, inquiryMobile]);

	const requirePhoneDestination = () => {
		if (!selectedService?.destinationIsPhone) return destination.trim();
		const phone = normalizeGhanaMobile(destination);
		if (!isValidGhanaMobile(phone)) {
			toast.error('Enter a valid 10-digit Ghana mobile (e.g. 024XXXXXXX).');
			return null;
		}
		if (phone !== destination) setDestination(phone);
		return phone;
	};

	const handleInquire = async () => {
		if (!serviceCode || !destination.trim()) {
			toast.error('Enter the destination first.');
			return;
		}
		const dest = requirePhoneDestination();
		if (dest == null) return;
		let mobileForInquire: string | undefined;
		if (selectedService?.inquiryRequiresMobile) {
			const mobile = normalizeGhanaMobile(inquiryMobile);
			if (!isValidGhanaMobile(mobile)) {
				toast.error('Enter a valid 10-digit Ghana mobile (e.g. 024XXXXXXX).');
				return;
			}
			setInquiryMobile(mobile);
			mobileForInquire = mobile;
		}
		setInquiryConfirmed(false);
		try {
			const result = await inquireVas({
				service_code: serviceCode,
				destination: dest,
				...(mobileForInquire ? { mobile: mobileForInquire } : {})
			}).unwrap();
			if (!result.ok) {
				setInquiry(null);
				toast.error(result.message || 'Inquiry failed.');
				return;
			}
			setInquiry(result);
			const opts = result.options || [];
			setSelectedOption(opts.length === 1 ? opts[0] : null);
			toast.success('Account found — confirm details.');
		} catch (err: any) {
			setInquiry(null);
			toast.error(err?.data?.message || err?.message || 'Inquiry failed.');
		}
	};

	const handleConfirmInquiry = () => {
		if (!inquiry) return;
		const opts = inquiry.options || [];
		if (selectedService?.inquiryPicksAccount && opts.length && !selectedOption) {
			toast.error('Select the meter / account.');
			return;
		}
		const name = selectedOption?.label || inquiry.customerName || selectedOption?.value || '';
		if (!name) {
			toast.error('No customer name returned — retry inquiry.');
			return;
		}
		setCustomerName(name);
		setSessionId(inquiry.sessionId || null);
		const floor = Number(inquiry.minAmount);
		setMinAmount(Number.isFinite(floor) && floor > 0 ? floor : null);
		const suggested = Number(inquiry.suggestedAmount);
		if (Number.isFinite(suggested) && suggested > 0) setAmount(String(suggested));
		if (selectedService?.vendUsesInquiryBundle) {
			const meterValue = selectedOption?.value || inquiry.accountNumber || destination.trim();
			setBundle({
				value: meterValue,
				display: meterValue,
				amount: Number(inquiry.suggestedAmount) || 0
			});
		}
		setInquiryConfirmed(true);
	};

	const handleLoadBundles = async () => {
		if (!serviceCode || !destination.trim()) {
			toast.error('Enter the destination first.');
			return;
		}
		const dest = requirePhoneDestination();
		if (dest == null) return;
		try {
			const result = await listBundles({
				service_code: serviceCode,
				destination: dest
			}).unwrap();
			if (!result.ok) {
				toast.error(result.message || 'Could not load bundles.');
				return;
			}
			setBundles(result.bundles || []);
			setBundle(null);
			if (!(result.bundles || []).length) toast.error('No bundles returned.');
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Could not load bundles.');
		}
	};

	const printVasReceipt = useCallback(
		async (tx: VasTransaction) => {
			if (!canThermalPrint) return;
			const cfg = loadPrintAgentConfig();
			if (!cfg.key) {
				toast.error('Pair Shopynn Print to print VAS receipts.');
				return;
			}
			try {
				const res = await printAgentFetch(getPrintAgentPrintUrl(cfg), {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						...printAgentHeaders(cfg)
					},
					body: JSON.stringify({
						receipt_type: 'vas',
						company_name: companyName || 'Shopynn',
						service_code: tx.service_code,
						service_label:
							(catalog?.services || []).find((s) => s.code === tx.service_code)?.label ||
							tx.service_code,
						destination: formatVasDestination(tx),
						customer_name: tx.customer_name,
						amount: tx.amount,
						commission_amount: tx.commission_amount,
						token: tx.token,
						token_formatted: tx.token_formatted,
						client_reference: tx.client_reference,
						status: tx.status,
						created_at: tx.created_at,
						copies: cfg.copies === 2 ? 2 : 1
					})
				});
				if (!res.ok) {
					const body = await res.json().catch(() => ({}));
					throw new Error(body?.message || `Print failed (${res.status})`);
				}
				toast.success('Receipt sent to printer.');
			} catch (err: any) {
				toast.error(err?.message || 'Could not print.');
			}
		},
		[canThermalPrint, catalog?.services, companyName]
	);

	const requestVendConfirm = () => {
		if (!selectedService) return;
		if (!destination.trim()) {
			toast.error('Destination is required.');
			return;
		}
		const phoneDest = selectedService.destinationIsPhone
			? requirePhoneDestination()
			: destination.trim();
		if (phoneDest == null) return;
		if (selectedService.needsInquiry && !inquiryConfirmed) {
			toast.error('Verify and confirm the account first.');
			return;
		}
		if (selectedService.needsBundles && !bundle) {
			toast.error('Select a bundle.');
			return;
		}
		if (selectedService.vendUsesInquiryBundle && !bundle?.value) {
			toast.error('Select the verified account / meter.');
			return;
		}
		const amt = selectedService.needsBundles ? Number(bundle?.amount) : Number(amount);
		if (!(amt > 0)) {
			toast.error('Enter a valid amount.');
			return;
		}
		if (minAmount != null && amt + 0.001 < minAmount) {
			toast.error(`Minimum amount is GHS ${money(minAmount)}.`);
			return;
		}
		if (selectedService.needsInquiry && !customerName) {
			toast.error('Verify the account first (Inquiry).');
			return;
		}

		if (selectedService.vendDestinationIsMobile && !isValidGhanaMobile(inquiryMobile)) {
			toast.error('Enter a valid 10-digit Ghana mobile (e.g. 024XXXXXXX).');
			return;
		}

		const floatBalance = Number(wallet?.balance);
		if (Number.isFinite(floatBalance) && floatBalance + 0.001 < amt) {
			toast.error(
				`Insufficient float. Available GHS ${money(floatBalance)}; this vend is GHS ${money(amt)}.`
			);
			return;
		}

		const vendDestination = selectedService.vendDestinationIsMobile
			? normalizeGhanaMobile(inquiryMobile)
			: phoneDest;
		const vendBundleCode = selectedService.needsBundles
			? bundle?.value
			: selectedService.vendUsesInquiryBundle
				? bundle?.value
				: undefined;
		const vendBundleDisplay = selectedService.needsBundles
			? bundle?.display
			: selectedService.vendUsesInquiryBundle
				? bundle?.value || bundle?.display
				: undefined;
		const meterValue = selectedService.vendUsesInquiryBundle
			? vendBundleCode || destination.trim()
			: undefined;

		setVendConfirm({
			serviceLabel: selectedService.label,
			destination: vendDestination,
			destinationLabel: selectedService.vendDestinationIsMobile
				? 'Customer mobile'
				: selectedService.destinationLabel || 'Destination',
			amount: amt,
			customerName: customerName || undefined,
			meter: meterValue || undefined,
			bundleDisplay: selectedService.needsBundles ? vendBundleDisplay || undefined : undefined,
			payload: {
				service_code: selectedService.code,
				destination: vendDestination,
				amount: amt,
				bundle_code: vendBundleCode || undefined,
				bundle_display: vendBundleDisplay || undefined,
				customer_name: customerName || undefined,
				session_id: sessionId || undefined,
				min_amount: minAmount != null ? minAmount : undefined
			}
		});
	};

	const executeVend = async () => {
		if (!vendConfirm) return;
		const pending = vendConfirm;
		try {
			const result = await vendVas(pending.payload).unwrap();
			setVendConfirm(null);

			const tx = result.transaction;
			void refetchWallet();
			void refetchTx();

			if (tx.status === 'SUCCESS') {
				clearVendInputs();
				if (tx.token_formatted || tx.token) {
					setActiveTx(tx);
					setEcgStatusModalOpen(String(tx.service_code || '').toUpperCase() === 'ECG');
					if (tx.token || canThermalPrint) void printVasReceipt(tx);
				} else {
					setActiveTx(null);
					setEcgStatusModalOpen(false);
					toast.success(
						`Vend successful · ${pending.serviceLabel} · GHS ${money(tx.amount)}`
					);
				}
			} else if (tx.status === 'PENDING') {
				setActiveTx(tx);
				setEcgStatusModalOpen(String(tx.service_code || '').toUpperCase() === 'ECG');
				clearVendInputs();
			} else {
				setActiveTx(null);
				setEcgStatusModalOpen(false);
				toast.error(result.message || tx.failure_message || 'Vend failed; wallet refunded.');
			}
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Vend failed.');
		}
	};

	const handleRefresh = async (id: string) => {
		try {
			const result = await refreshStatus(id).unwrap();
			const tx = result.transaction;
			setDetailTx((prev) => (prev?.id === tx.id ? tx : prev));
			void refetchWallet();
			void refetchTx();
			if (tx.status === 'SUCCESS') {
				if (tx.token_formatted || tx.token) {
					setActiveTx(tx);
					setEcgStatusModalOpen(String(tx.service_code || '').toUpperCase() === 'ECG');
					if (tx.token) void printVasReceipt(tx);
				} else {
					setActiveTx(null);
					setEcgStatusModalOpen(false);
					toast.success('Transaction successful.');
				}
			} else if (result.stillPending || tx.status === 'PENDING') {
				setActiveTx(tx);
				setEcgStatusModalOpen(String(tx.service_code || '').toUpperCase() === 'ECG');
				toast('Still pending — do not re-vend.', { icon: '⏳' });
			} else if (tx.status === 'FAILED') {
				setActiveTx(null);
				setEcgStatusModalOpen(false);
				toast.error(tx.failure_message || 'Transaction failed; wallet refunded.');
			}
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Status check failed.');
		}
	};

	const openTxDetail = async (tx: VasTransaction) => {
		setDetailTx(tx);
		try {
			const fresh = await fetchTxDetail(tx.id).unwrap();
			setDetailTx(fresh);
		} catch {
			// Keep list snapshot if detail fetch fails.
		}
	};

	const copyToken = async (tx: VasTransaction) => {
		const value = tokenCopyValue(tx);
		if (!value) {
			toast.error('No token to copy.');
			return;
		}
		try {
			await navigator.clipboard.writeText(value);
			toast.success('Token copied.');
		} catch {
			toast.error('Could not copy token.');
		}
	};

	const handleDeposit = async () => {
		const amt = Number(depositAmount);
		if (!(amt > 0)) {
			toast.error('Enter a deposit amount.');
			return;
		}
		try {
			await createDeposit({ amount: amt, note: depositNote || undefined }).unwrap();
			toast.success('Deposit request submitted. Float credits after platform approval.');
			closeDepositModal();
		} catch (err: any) {
			toast.error(err?.data?.message || err?.message || 'Deposit request failed.');
		}
	};

	if (!canVend) {
		return (
			<Alert severity="info">
				Quick Vend is not available on your role or plan. Upgrade to Solo or ask an owner to grant VAS
				access.
			</Alert>
		);
	}

	if (catalogLoading) {
		return (
			<Box className="flex justify-center py-12">
				<CircularProgress size={28} />
			</Box>
		);
	}

	const busy = vendState.isLoading || inquireState.isFetching || bundlesState.isFetching;

	const floatCard = (
		<Box
			className="rounded-2xl border border-divider p-4"
			sx={{ backgroundColor: 'background.paper' }}
		>
			<Typography
				variant="caption"
				color="text.secondary"
				className="font-semibold uppercase tracking-wider"
			>
				Available float
			</Typography>
			<Box className="mt-2 flex items-end justify-between gap-3">
				<Typography
					variant="h3"
					className="font-extrabold leading-none tracking-tight"
					sx={{ letterSpacing: '-0.03em' }}
				>
					GHS {money(wallet?.balance)}
				</Typography>
				<FuseSvgIcon size={28} color="action">
					heroicons-outline:wallet
				</FuseSvgIcon>
			</Box>
			<Typography variant="body2" color="text.secondary" className="mt-2">
				Float is debited when you confirm a vend.
			</Typography>
			{Number(wallet?.commission_balance) > 0 ? (
				<Typography variant="caption" color="text.secondary" className="mt-1 block">
					Commission GHS {money(wallet?.commission_balance)} ·{' '}
					<Link href="/trading/vas-wallet" className="underline">
						Wallet
					</Link>
				</Typography>
			) : (
				<Typography variant="caption" color="text.secondary" className="mt-1 block">
					<Link href="/trading/vas-wallet" className="underline">
						Float & commissions
					</Link>
				</Typography>
			)}
			{canDeposit ? (
				<Button
					fullWidth
					variant="contained"
					className="mt-3"
					onClick={() => {
						setDepositAmount('');
						setDepositNote('');
						setShowDeposit(true);
					}}
					sx={{
						mt: 2,
						borderRadius: 2,
						fontWeight: 700,
						textTransform: 'none'
					}}
					startIcon={<FuseSvgIcon size={16}>heroicons-outline:plus</FuseSvgIcon>}
				>
					Top up float
				</Button>
			) : null}
		</Box>
	);

	const recentList =
		recentTx.length || canViewAllTx ? (
			<Box>
				<Box className="mb-2 flex items-center justify-between gap-2">
					<Typography variant="subtitle2" className="font-bold">
						Recent vends
					</Typography>
					{canViewAllTx ? (
						<Button
							component={Link}
							href="/trading/vas-transactions"
							size="small"
							color="inherit"
							endIcon={<FuseSvgIcon size={14}>heroicons-outline:arrow-right</FuseSvgIcon>}
							sx={{ textTransform: 'none', fontWeight: 600 }}
						>
							See all
						</Button>
					) : (
						<Typography variant="caption" color="text.secondary">
							{recentTx.length} latest
						</Typography>
					)}
				</Box>
				{recentTx.length === 0 ? (
					<Typography variant="body2" color="text.secondary">
						No vends yet today.
					</Typography>
				) : (
					<Stack spacing={0.75}>
						{recentTx.map((tx) => {
							const brand = getVasServiceBrand(tx.service_code);
							return (
								<button
									key={tx.id}
									type="button"
									onClick={() => void openTxDetail(tx)}
									className="flex w-full items-center gap-2 rounded-xl border border-divider px-2.5 py-2 text-left transition-colors hover:bg-black/[0.02]"
								>
									<BrandMark brand={brand} size={28} />
									<Box className="min-w-0 flex-1">
										<Box className="flex items-center justify-between gap-2">
											<Typography variant="body2" className="truncate text-[13px] font-semibold">
												{brand.short}
											</Typography>
											<VasStatusPill status={tx.status} />
										</Box>
										<Typography
											variant="caption"
											color="text.secondary"
											className="block truncate leading-tight"
										>
											{formatVasDestination(tx)}
										</Typography>
										<Box className="mt-0.5 flex items-center justify-between gap-2">
											<Typography variant="caption" className="font-medium">
												GHS {money(tx.amount)}
											</Typography>
											<Typography variant="caption" color="text.secondary">
												{formatTxTime(tx.created_at)}
											</Typography>
										</Box>
									</Box>
									<FuseSvgIcon size={14} color="action">
										heroicons-outline:chevron-right
									</FuseSvgIcon>
								</button>
							);
						})}
					</Stack>
				)}
			</Box>
		) : null;

	return (
		<>
			{/* Mobile float strip (sidebar float is lg+) */}
			<Box className="mb-4 lg:hidden">{floatCard}</Box>

			<Box className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start lg:gap-6">
				{/* Left — vend column */}
				<Box className="flex min-w-0 flex-col gap-4 lg:col-span-7 xl:col-span-8">
					{catalog && !catalog.configured ? (
						<Alert
							severity="info"
							icon={<FuseSvgIcon size={18}>heroicons-outline:beaker</FuseSvgIcon>}
						>
							Dev stub — live VAS credentials are not configured on the API.
						</Alert>
					) : null}

					{activeTx?.status === 'PENDING' &&
					String(activeTx.service_code || '').toUpperCase() !== 'ECG' ? (
						<Alert
							severity="warning"
							action={
								<Button
									color="inherit"
									size="small"
									disabled={refreshState.isLoading}
									onClick={() => void handleRefresh(activeTx.id)}
								>
									Refresh
								</Button>
							}
						>
							Do not re-vend — pending ({activeTx.client_reference})
						</Alert>
					) : null}

					{activeTx?.status === 'PENDING' &&
					String(activeTx.service_code || '').toUpperCase() === 'ECG' &&
					!ecgStatusModalOpen ? (
						<Alert
							severity="warning"
							action={
								<Button
									color="inherit"
									size="small"
									onClick={() => setEcgStatusModalOpen(true)}
								>
									Open
								</Button>
							}
						>
							ECG pending — do not re-vend. Tap Open for status.
						</Alert>
					) : null}

					{/* Step panels */}
					<Box className="flex flex-col gap-3">
						{/* Step 1 — Category */}
						<Box
							className="rounded-2xl border p-3 sm:p-3.5"
							sx={{ borderColor: 'divider', backgroundColor: 'background.paper' }}
						>
							<Box className="mb-2.5 flex items-center gap-2">
								<span
									className="flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-extrabold text-white"
									style={{ backgroundColor: categoryMeta.color }}
								>
									1
								</span>
								<Typography variant="subtitle2" className="font-bold">
									Category
								</Typography>
							</Box>
							<Box className="flex flex-wrap gap-2">
								{(catalog?.categories || []).map((c) => {
									const meta = getVasCategoryMeta(c.code);
									const on = category === c.code;
									return (
										<button
											key={c.code}
											type="button"
											onClick={() => selectCategory(c.code)}
											className="inline-flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 transition-colors sm:px-4 sm:py-3"
											style={{
												backgroundColor: on ? meta.soft : 'var(--mui-palette-action-hover)',
												color: on ? meta.color : undefined
											}}
										>
											<span
												className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
												style={{
													backgroundColor: on
														? 'var(--mui-palette-background-paper)'
														: `${meta.color}14`,
													color: meta.color
												}}
											>
												<FuseSvgIcon size={20}>{meta.icon}</FuseSvgIcon>
											</span>
											<span className="text-sm font-bold whitespace-nowrap">{c.label}</span>
										</button>
									);
								})}
							</Box>
						</Box>

						{/* Step 2 — Provider */}
						<Box
							className="rounded-2xl border p-3 sm:p-3.5"
							sx={{ borderColor: 'divider', backgroundColor: 'background.paper' }}
						>
							<Box className="mb-2.5 flex items-center gap-2">
								<span
									className="flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-extrabold text-white"
									style={{ backgroundColor: accent }}
								>
									2
								</span>
								<Typography variant="subtitle2" className="font-bold">
									Provider
								</Typography>
							</Box>
							<Box className="grid grid-cols-3 gap-2 sm:grid-cols-4">
								{services.map((s) => {
									const brand = getVasServiceBrand(s.code);
									const on = serviceCode === s.code;
									return (
										<button
											key={s.code}
											type="button"
											onClick={() => setServiceCode(s.code)}
											className="flex flex-col items-center rounded-xl border px-2 py-2.5 text-center transition-colors"
											style={{
												backgroundColor: on ? brand.soft : 'transparent',
												borderColor: on ? brand.color : 'rgba(0, 0, 0, 0.23)',
												borderWidth: on ? 2 : 1
											}}
										>
											<BrandMark brand={brand} size={32} />
											<span
												className="mt-1.5 truncate text-xs font-bold"
												style={{ color: on ? brand.color : undefined }}
											>
												{brand.short}
											</span>
										</button>
									);
								})}
							</Box>
							{services.length === 0 ? (
								<Typography variant="caption" color="text.secondary">
									No providers in this category
								</Typography>
							) : null}
						</Box>

						{/* Step 3 — Details */}
						<Box
							className="overflow-hidden rounded-2xl border"
							sx={{ borderColor: 'divider', backgroundColor: 'background.paper' }}
						>
							{selectedService ? (
								<Box sx={{ height: 3, backgroundColor: accent }} />
							) : null}
							<Box className="space-y-2.5 p-3 sm:p-4">
								<Box className="flex items-center gap-2">
									<span
										className="flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-extrabold text-white"
										style={{ backgroundColor: accent }}
									>
										3
									</span>
									<Typography variant="subtitle2" className="font-bold">
										Details
									</Typography>
									{selectedService ? (
										<Typography
											variant="caption"
											className="ml-auto font-bold truncate"
											sx={{ color: accent }}
										>
											{selectedService.label}
										</Typography>
									) : null}
								</Box>

								<TextField
									label={selectedService?.destinationLabel || 'Destination'}
									value={destination}
									onChange={(e) =>
										setDestination(
											selectedService?.destinationIsPhone
												? ghanaPhoneDigitsOnly(e.target.value)
												: e.target.value
										)
									}
									fullWidth
									size="small"
									disabled={inquiryConfirmed}
									placeholder={selectedService?.destinationIsPhone ? '024XXXXXXX' : undefined}
									inputProps={
										selectedService?.destinationIsPhone
											? { inputMode: 'numeric', maxLength: 10, pattern: '[0-9]*' }
											: undefined
									}
									helperText={
										selectedService?.destinationIsPhone &&
										destination &&
										!isValidGhanaMobile(destination)
											? '10-digit Ghana number starting with 0'
											: undefined
									}
									error={
										Boolean(selectedService?.destinationIsPhone) &&
										Boolean(destination) &&
										!isValidGhanaMobile(destination)
									}
								/>

								{selectedService?.inquiryRequiresMobile ? (
									<TextField
										label="Customer mobile"
										value={inquiryMobile}
										onChange={(e) => setInquiryMobile(ghanaPhoneDigitsOnly(e.target.value))}
										fullWidth
										size="small"
										disabled={inquiryConfirmed}
										placeholder="024XXXXXXX"
										inputProps={{ inputMode: 'numeric', maxLength: 10, pattern: '[0-9]*' }}
										helperText={
											inquiryMobile && !isValidGhanaMobile(inquiryMobile)
												? '10-digit Ghana number starting with 0'
												: undefined
										}
										error={Boolean(inquiryMobile) && !isValidGhanaMobile(inquiryMobile)}
									/>
								) : null}

								{selectedService?.needsInquiry && !inquiryConfirmed ? (
									<Stack spacing={1}>
										<Button
											variant="outlined"
											size="small"
											onClick={() => void handleInquire()}
											disabled={busy}
											sx={{
												borderColor: accent,
												color: accent,
												textTransform: 'none',
												fontWeight: 600
											}}
											startIcon={
												<FuseSvgIcon size={16}>
													heroicons-outline:magnifying-glass
												</FuseSvgIcon>
											}
										>
											{inquiry ? 'Re-check account' : 'Verify account'}
										</Button>

										{inquiry ? (
											<Box
												className="space-y-2 rounded-xl border p-3"
												sx={{
													backgroundColor: selectedBrand.soft,
													borderColor: `${accent}55`
												}}
											>
												<Typography variant="subtitle2" className="font-bold">
													Confirm account
												</Typography>
												{(inquiry.fields || [])
													.filter(
														(f) => f.key !== 'sessionid' && f.key !== 'session id'
													)
													.map((f) => (
														<Box
															key={`${f.key}-${f.value}`}
															className="flex justify-between gap-3"
														>
															<Typography variant="caption" color="text.secondary">
																{formatInquiryLabel(f.label)}
															</Typography>
															<Typography
																variant="body2"
																className="font-medium text-right"
															>
																{f.value}
															</Typography>
														</Box>
													))}
												{inquiry.customerName && !(inquiry.fields || []).length ? (
													<Box className="flex justify-between gap-3">
														<Typography variant="caption" color="text.secondary">
															Customer
														</Typography>
														<Typography variant="body2" className="font-medium">
															{inquiry.customerName}
														</Typography>
													</Box>
												) : null}
												{inquiry.minAmount != null && Number(inquiry.minAmount) > 0 ? (
													<Typography
														component="p"
														variant="caption"
														sx={{ color: accent, display: 'block' }}
														className="font-semibold"
													>
														Minimum vend: GHS {money(inquiry.minAmount)}
													</Typography>
												) : null}
												{(inquiry.options || []).length ? (
													<Box className="pt-1">
														<Typography variant="caption" color="text.secondary">
															Select meter / account
														</Typography>
														<Box
															className="-mx-1 mt-1.5 flex gap-2 overflow-x-auto px-1 pb-1"
															sx={{ scrollSnapType: 'x mandatory' }}
														>
															{(inquiry.options || []).map((opt) => {
																const on = selectedOption?.value === opt.value;
																return (
																	<button
																		key={opt.value}
																		type="button"
																		onClick={() => setSelectedOption(opt)}
																		className="flex w-44 shrink-0 flex-col rounded-xl border px-3 py-2.5 text-left"
																		style={{
																			scrollSnapAlign: 'start',
																			backgroundColor:
																				'var(--mui-palette-background-paper)',
																			borderColor: on
																				? accent
																				: 'rgba(0, 0, 0, 0.23)',
																			boxShadow: on
																				? `inset 0 0 0 1px ${accent}`
																				: undefined
																		}}
																	>
																		<span className="text-sm font-semibold leading-snug">
																			{opt.label}
																		</span>
																		<span
																			className="mt-1.5 text-xs font-medium"
																			style={{
																				color: on ? accent : undefined,
																				opacity: on ? 1 : 0.65
																			}}
																		>
																			{opt.value}
																		</span>
																	</button>
																);
															})}
														</Box>
													</Box>
												) : null}
												<Button
													fullWidth
													variant="contained"
													onClick={handleConfirmInquiry}
													sx={{
														mt: 0.5,
														py: 1.1,
														textTransform: 'none',
														fontWeight: 700,
														backgroundColor: accent,
														color: selectedBrand.text || '#fff',
														'&:hover': {
															backgroundColor: accent,
															filter: 'brightness(0.92)'
														}
													}}
												>
													Confirm & continue
												</Button>
											</Box>
										) : null}
									</Stack>
								) : null}

								{selectedService?.needsInquiry && inquiryConfirmed ? (
									<Box
										className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2"
										sx={{
											backgroundColor: selectedBrand.soft,
											borderColor: `${accent}55`
										}}
									>
										<Box className="min-w-0">
											<Typography variant="caption" color="text.secondary">
												Verified
											</Typography>
											<Typography variant="body2" className="font-semibold truncate">
												{customerName}
											</Typography>
											{bundle?.value && selectedService.vendUsesInquiryBundle ? (
												<Typography variant="caption" color="text.secondary">
													{bundle.value}
												</Typography>
											) : null}
										</Box>
										<Button
											size="small"
											onClick={() => {
												setInquiryConfirmed(false);
												setInquiry(null);
												setSelectedOption(null);
												setSessionId(null);
												setMinAmount(null);
												setCustomerName('');
												setAmount('');
												if (selectedService.vendUsesInquiryBundle) setBundle(null);
											}}
											sx={{ color: accent, textTransform: 'none', flexShrink: 0 }}
										>
											Change
										</Button>
									</Box>
								) : null}

								{(!selectedService?.needsInquiry || inquiryConfirmed) &&
								selectedService?.needsBundles ? (
									<Stack spacing={1}>
										<Button
											variant="outlined"
											size="small"
											onClick={() => void handleLoadBundles()}
											disabled={busy}
											sx={{
												borderColor: accent,
												color: accent,
												textTransform: 'none',
												fontWeight: 600
											}}
											startIcon={
												<FuseSvgIcon size={16}>heroicons-outline:cube</FuseSvgIcon>
											}
										>
											Load bundles
										</Button>
										{bundles.length ? (
											<Box
												className="-mx-1 flex items-stretch gap-2 overflow-x-auto px-1 pb-1"
												sx={{ scrollSnapType: 'x mandatory' }}
											>
												{bundles.map((b) => {
													const on =
														bundle?.value === b.value &&
														Number(bundle?.amount) === Number(b.amount);
													return (
														<button
															key={`${b.value}-${b.amount}`}
															type="button"
															onClick={() => {
																setBundle(b);
																setAmount(String(b.amount));
															}}
															className="relative flex min-w-[9.25rem] flex-1 shrink-0 flex-col rounded-xl border px-3 py-3 text-left"
															style={{
																scrollSnapAlign: 'start',
																backgroundColor: on
																	? selectedBrand.soft
																	: 'var(--mui-palette-background-paper)',
																borderColor: on ? accent : 'rgba(0, 0, 0, 0.23)',
																boxShadow: on ? `inset 0 0 0 1px ${accent}` : undefined
															}}
														>
															{on ? (
																<FuseSvgIcon
																	size={16}
																	className="absolute top-2 right-2"
																	sx={{ color: accent }}
																>
																	heroicons-outline:check-circle
																</FuseSvgIcon>
															) : null}
															<span className="pr-5 text-sm font-semibold leading-snug">
																{b.display}
															</span>
															<span
																className="mt-2 text-base font-extrabold"
																style={{ color: on ? accent : undefined }}
															>
																GHS {money(b.amount)}
															</span>
														</button>
													);
												})}
											</Box>
										) : null}
									</Stack>
								) : null}

								{(!selectedService?.needsInquiry || inquiryConfirmed) &&
								!selectedService?.needsBundles ? (
									<Box className="flex flex-col gap-2 sm:flex-row sm:items-start">
										<TextField
											label={
												minAmount != null
													? `Amount · min ${money(minAmount)}`
													: 'Amount (GHS)'
											}
											type="number"
											value={amount}
											onChange={(e) => setAmount(e.target.value)}
											size="small"
											sx={{ flex: 1, minWidth: 0 }}
											inputProps={{ min: minAmount ?? 0, step: '0.01' }}
										/>
										<Box className="flex items-center gap-1.5">
											{[5, 10, 20, 50]
												.filter((n) => minAmount == null || n + 0.001 >= minAmount)
												.map((n) => {
													const on = Number(amount) === n;
													return (
														<button
															key={n}
															type="button"
															onClick={() => setAmount(String(n))}
															className="box-border h-8 min-w-12 flex-1 rounded border bg-transparent px-3 text-sm font-semibold sm:flex-none"
															style={{
																backgroundColor: on ? selectedBrand.soft : 'transparent',
																borderColor: on ? accent : 'rgba(0, 0, 0, 0.23)',
																color: on ? accent : 'inherit'
															}}
														>
															{n}
														</button>
													);
												})}
										</Box>
									</Box>
								) : null}

								{!selectedService?.needsInquiry || inquiryConfirmed ? (
									<Button
										variant="contained"
										size="large"
										fullWidth
										disabled={busy || activeTx?.status === 'PENDING' || !selectedService}
										onClick={requestVendConfirm}
										sx={{
											mt: 0.5,
											py: 1.6,
											borderRadius: 2,
											backgroundColor: accent,
											color: selectedBrand.text || '#fff',
											fontWeight: 800,
											fontSize: '1rem',
											textTransform: 'none',
											'&:hover': {
												backgroundColor: accent,
												filter: 'brightness(0.92)'
											},
											'&.Mui-disabled': {
												color: 'rgba(255,255,255,0.7)'
											}
										}}
										startIcon={
											vendState.isLoading ? undefined : (
												<FuseSvgIcon size={20}>heroicons-outline:bolt</FuseSvgIcon>
											)
										}
									>
										{vendState.isLoading ? 'Vending…' : 'Vend now'}
									</Button>
								) : null}
							</Box>
						</Box>
					</Box>

					{/* Recent on mobile (below form) */}
					<Box className="lg:hidden">{recentList}</Box>
				</Box>

				{/* Right — float + recent (desktop) */}
				<Box className="hidden min-w-0 flex-col gap-4 lg:col-span-5 lg:flex xl:col-span-4">
					<Box className="lg:sticky lg:top-4 lg:flex lg:flex-col lg:gap-4">
						{floatCard}
						{recentList}
					</Box>
				</Box>
			</Box>

			<Dialog
				open={Boolean(vendConfirm)}
				onClose={() => {
					if (!vendState.isLoading) setVendConfirm(null);
				}}
				fullWidth
				maxWidth="xs"
			>
				<DialogTitle>Confirm vend</DialogTitle>
				<DialogContent className="space-y-3 pt-2">
					<Typography variant="body2" color="text.secondary">
						Check the details before debiting float.
					</Typography>
					<Box className="rounded-xl border border-divider px-3 py-2.5 space-y-1.5">
						{[
							['Service', vendConfirm?.serviceLabel],
							vendConfirm?.meter ? ['Meter / account', vendConfirm.meter] : null,
							[
								vendConfirm?.destinationLabel || 'Destination',
								vendConfirm?.destination
							],
							vendConfirm?.customerName ? ['Customer', vendConfirm.customerName] : null,
							vendConfirm?.bundleDisplay ? ['Bundle', vendConfirm.bundleDisplay] : null,
							['Amount', vendConfirm ? `GHS ${money(vendConfirm.amount)}` : null]
						]
							.filter(Boolean)
							.map((row) => {
								const [label, value] = row as [string, string];
								return (
									<Box key={label} className="flex items-start justify-between gap-3">
										<Typography variant="caption" color="text.secondary">
											{label}
										</Typography>
										<Typography variant="body2" className="text-right font-semibold">
											{value}
										</Typography>
									</Box>
								);
							})}
					</Box>
				</DialogContent>
				<DialogActions className="px-6 pb-4">
					<Button
						onClick={() => setVendConfirm(null)}
						disabled={vendState.isLoading}
						sx={{ textTransform: 'none' }}
					>
						Cancel
					</Button>
					<Button
						variant="contained"
						disabled={vendState.isLoading}
						onClick={() => void executeVend()}
						sx={{
							textTransform: 'none',
							fontWeight: 700,
							backgroundColor: accent,
							color: selectedBrand.text || '#fff',
							'&:hover': { backgroundColor: accent, filter: 'brightness(0.92)' }
						}}
					>
						{vendState.isLoading ? 'Vending…' : 'Confirm & vend'}
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog
				open={Boolean(
					ecgStatusModalOpen &&
						activeTx &&
						String(activeTx.service_code || '').toUpperCase() === 'ECG' &&
						(activeTx.status === 'PENDING' ||
							(activeTx.status === 'SUCCESS' &&
								Boolean(activeTx.token_formatted || activeTx.token)))
				)}
				onClose={() => {
					if (activeTx?.status === 'SUCCESS') {
						setActiveTx(null);
					}
					setEcgStatusModalOpen(false);
				}}
				fullWidth
				maxWidth="xs"
			>
				<DialogTitle>
					{activeTx?.status === 'PENDING' ? 'ECG pending' : 'ECG token'}
				</DialogTitle>
				<DialogContent className="space-y-3 pt-2">
					{activeTx?.status === 'PENDING' ? (
						<>
							<Alert severity="warning">Do not re-vend while this request is processing.</Alert>
							<Typography variant="body2" color="text.secondary">
								Your ECG prepaid request is still pending. Wait for the token before trying
								again.
							</Typography>
							{activeTx.client_reference ? (
								<Typography variant="caption" color="warning.dark">
									Ref · {activeTx.client_reference}
								</Typography>
							) : null}
						</>
					) : activeTx?.status === 'SUCCESS' ? (
						<>
							<Typography variant="body2" color="text.secondary">
								Vend successful · GHS {money(activeTx.amount)} · tap token to copy
							</Typography>
							<button
								type="button"
								className="w-full rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-4 text-center"
								onClick={() => void copyToken(activeTx)}
								title="Copy token"
							>
								<span className="block text-xl font-semibold tracking-wider text-emerald-800">
									{activeTx.token_formatted || activeTx.token}
								</span>
							</button>
						</>
					) : null}
				</DialogContent>
				<DialogActions className="px-6 pb-4">
					{activeTx?.status === 'PENDING' ? (
						<>
							<Button onClick={() => setEcgStatusModalOpen(false)}>Close</Button>
							<Button
								variant="contained"
								color="warning"
								disabled={refreshState.isLoading}
								onClick={() => void handleRefresh(activeTx.id)}
							>
								{refreshState.isLoading ? 'Checking…' : 'Refresh status'}
							</Button>
						</>
					) : (
						<>
							<Button onClick={() => void copyToken(activeTx!)}>Copy token</Button>
							{canThermalPrint ? (
								<Button onClick={() => void printVasReceipt(activeTx!)}>Print</Button>
							) : null}
							<Button
								variant="contained"
								color="success"
								onClick={() => {
									setActiveTx(null);
									setEcgStatusModalOpen(false);
								}}
							>
								Done
							</Button>
						</>
					)}
				</DialogActions>
			</Dialog>

			{canDeposit ? (
				<Dialog open={showDeposit} onClose={closeDepositModal} fullWidth maxWidth="xs">
					<DialogTitle>Request float top-up</DialogTitle>
					<DialogContent className="space-y-3 pt-2">
						<Typography
							component="p"
							variant="caption"
							color="text.secondary"
							sx={{ display: 'block', mb: 1.5 }}
						>
							Current float · GHS {money(wallet?.balance)}
						</Typography>
						<TextField
							label="Amount (GHS)"
							type="number"
							size="small"
							fullWidth
							value={depositAmount}
							onChange={(e) => setDepositAmount(e.target.value)}
							inputProps={{ min: 0, step: '0.01' }}
						/>
						<TextField
							label="Note / MoMo ref"
							size="small"
							fullWidth
							value={depositNote}
							onChange={(e) => setDepositNote(e.target.value)}
						/>
					</DialogContent>
					<DialogActions className="px-6 pb-4">
						<Button onClick={closeDepositModal}>Cancel</Button>
						<Button
							variant="contained"
							color="primary"
							disabled={depositState.isLoading}
							onClick={() => void handleDeposit()}
							sx={{ textTransform: 'none', fontWeight: 700 }}
						>
							{depositState.isLoading ? 'Submitting…' : 'Submit request'}
						</Button>
					</DialogActions>
				</Dialog>
			) : null}

			<Dialog open={Boolean(detailTx)} onClose={() => setDetailTx(null)} fullWidth maxWidth="sm">
				<DialogTitle>Transaction details</DialogTitle>
				<DialogContent className="space-y-3">
					{detailTx ? (
						<>
							<Box className="flex items-center gap-3">
								<BrandMark brand={getVasServiceBrand(detailTx.service_code)} size={40} />
								<Box className="min-w-0 flex-1">
									<Typography variant="subtitle1" className="font-semibold">
										{formatVasServiceLabel(detailTx.service_code)}
									</Typography>
									<Typography variant="caption" color="text.secondary">
										{getVasServiceBrand(detailTx.service_code).short}
									</Typography>
								</Box>
								<VasStatusPill status={detailTx.status} />
							</Box>

							{(
								[
									['Destination', formatVasDestination(detailTx)],
									['Customer', detailTx.customer_name || '—'],
									...(detailTx.bundle_display || detailTx.bundle_code
										? ([
												[
													'Bundle',
													detailTx.bundle_display || detailTx.bundle_code || '—'
												]
											] as [string, string][])
										: []),
									['Amount', `GHS ${money(detailTx.amount)}`],
									['Commission', `GHS ${money(detailTx.commission_amount)}`],
									['Net debit', `GHS ${money(detailTx.net_debit)}`],
									['Reference', detailTx.client_reference],
									['Created', formatTxTimestamp(detailTx.created_at)],
									...(detailTx.status === 'REFUNDED'
										? ([
												['Refunded', formatTxTimestamp(detailTx.refunded_at)],
												['Refund note', detailTx.refund_note || '—']
											] as [string, string][])
										: [])
								] as [string, string][]
							)
								.filter(([label]) => {
									const code = String(detailTx.service_code || '').toUpperCase();
									if (
										label === 'Bundle' &&
										(code === 'ECG' || code === 'GHANA_WATER')
									) {
										return false;
									}
									return true;
								})
								.map(([label, value]) => (
								<Box key={label} className="border-b border-divider py-2">
									<Typography variant="caption" color="text.secondary">
										{label}
									</Typography>
									<Typography variant="body2" className="font-medium break-all">
										{value}
									</Typography>
								</Box>
							))}

							{detailTx.token_formatted ? (
								<Alert
									severity="success"
									action={
										<Button color="inherit" size="small" onClick={() => void copyToken(detailTx)}>
											Copy
										</Button>
									}
								>
									<button
										type="button"
										className="text-left"
										onClick={() => void copyToken(detailTx)}
										title="Copy token"
									>
										ECG token:{' '}
										<strong className="tracking-wider underline decoration-dotted">
											{detailTx.token_formatted}
										</strong>
									</button>
								</Alert>
							) : null}

							{detailTx.status === 'REFUNDED' ? (
								<Alert severity="info">
									Refunded by Shopynn support
									{detailTx.refund_note ? `: ${detailTx.refund_note}` : '.'}
								</Alert>
							) : null}
							{detailTx.failure_message && detailTx.status !== 'REFUNDED' ? (
								<Alert severity="error">{detailTx.failure_message}</Alert>
							) : null}
						</>
					) : null}
				</DialogContent>
				<DialogActions className="px-6 pb-4">
					<Button onClick={() => setDetailTx(null)}>Close</Button>
					{detailTx?.token_formatted && canThermalPrint ? (
						<Button onClick={() => void printVasReceipt(detailTx)}>Print</Button>
					) : null}
					{detailTx?.status === 'PENDING' ? (
						<Button
							variant="contained"
							color="warning"
							disabled={refreshState.isLoading}
							onClick={() => void handleRefresh(detailTx.id)}
						>
							{refreshState.isLoading ? 'Checking…' : 'Check status'}
						</Button>
					) : null}
				</DialogActions>
			</Dialog>
		</>
	);
}
