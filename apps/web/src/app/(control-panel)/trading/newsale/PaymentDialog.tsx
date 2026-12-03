'use client';

import * as React from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import {
	Alert,
	Autocomplete,
	Box,
	CircularProgress,
	MenuItem,
	TextField,
	Typography
} from '@mui/material';
import { useThemeMediaQuery } from '@fuse/hooks';
import { showMessage } from '@fuse/core/FuseMessage/fuseMessageSlice';
import { useAppDispatch } from 'src/store/hooks';
import {
	useInitiatePaymentMutation,
	useLazyVerifyPaymentQuery,
	useLazyGetOpenPosMomoPaymentQuery,
	useAbandonPosMomoPaymentMutation,
	useParkPosMomoPaymentMutation,
	useSubmitPaymentOtpMutation,
	useGetMomoPaymentChargeQuery
} from '../../billing/SubscriptionApi';
import { MOMO_NETWORK_OPTIONS } from '@/utils/momoNetworks';
import { collectionCharge, normalizeFeePayer, type MomoFeePayer } from '@/utils/momoFeePayer';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { normalizeWarehousePrinterType } from '../../setups/stores/models/WarehouseModel';
import { appConfirm } from '@/utils/appConfirm';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';

function toMoney(n: number) {
	return Math.round((Number(n) || 0) * 100) / 100;
}

function formatGhs(n: number) {
	return `GHS ${toMoney(n).toFixed(2)}`;
}

function paymentGatewayStatus(res: any): string {
	const nested = res?.data?.status;
	const top = res?.status;
	if (typeof nested === 'string' && nested.trim()) return nested.trim().toLowerCase();
	if (typeof top === 'string' && top.trim() && Number.isNaN(Number(top))) return top.trim().toLowerCase();
	return '';
}

function isPaidStatus(status: string) {
	return ['success', 'paid', 'completed'].includes(status);
}

function isFailedStatus(status: string) {
	return ['failed', 'abandoned', 'reversed', 'cancelled', 'canceled'].includes(status);
}

export type PosCartSnapshot = {
	warehouse_id?: string | null;
	warehouse_name?: string | null;
	customer_id?: string | null;
	customer_name?: string | null;
	products: Array<Record<string, unknown>>;
	bulk_discount?: unknown;
	provider?: string | null;
};

type PaymentDialogProps = {
	open: boolean;
	handleClose: (data: false | Record<string, unknown>) => void;
	saleTotal?: number;
	/** Required for partial / on-credit cash tenders */
	customerId?: string | null;
	/** Available store credit balance for the selected customer */
	availableStoreCredit?: number;
	/** Warehouse printer preference — drives Complete & print vs Complete sale */
	printerType?: string | null;
	/** Cart to persist when parking MoMo and serving the next customer */
	getCartSnapshot?: () => PosCartSnapshot | null;
	/** Prefill when resuming a parked MoMo payment */
	resumeMomo?: {
		transactionRef: string;
		phone?: string;
		provider?: string;
		chargePaid?: boolean;
		statusText?: string;
	} | null;
};

export default function PaymentDialog({
	open,
	handleClose,
	saleTotal = 0,
	customerId = null,
	availableStoreCredit = 0,
	printerType,
	getCartSnapshot,
	resumeMomo
}: PaymentDialogProps) {
	const isMobile = useThemeMediaQuery((theme) => theme.breakpoints.down('lg'));
	const resolvedPrinter = normalizeWarehousePrinterType(printerType);
	const willAutoPrint = resolvedPrinter === 'thermal' || resolvedPrinter === 'a4';
	const completeLabel = willAutoPrint ? 'Complete & print' : 'Complete sale';
	const [paymentType, setPaymentType] = React.useState('');
	const [amountTendered, setAmountTendered] = React.useState('');
	const [storeCreditInput, setStoreCreditInput] = React.useState('');
	const [transNumber, setTransNumber] = React.useState('');
	const [network, setNetwork] = React.useState('mtn');
	const [voucher, setVoucher] = React.useState('');
	const [otp, setOtp] = React.useState('');
	const [otpStep, setOtpStep] = React.useState(false);
	const [transactionRef, setTransactionRef] = React.useState<string | null>(null);
	const [checkoutUrl, setCheckoutUrl] = React.useState<string | null>(null);
	const [chargePaid, setChargePaid] = React.useState(false);
	const [chargeFailed, setChargeFailed] = React.useState(false);
	const [statusText, setStatusText] = React.useState('');
	const [sending, setSending] = React.useState(false);
	const [parking, setParking] = React.useState(false);
	const [feePayer, setFeePayer] = React.useState<MomoFeePayer>('customer');
	const pollRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
	const resumeAppliedRef = React.useRef(false);

	const dispatch = useAppDispatch();
	const { data: chargeSettings } = useGetMomoPaymentChargeQuery();
	const [initiatePayment] = useInitiatePaymentMutation();
	const [submitOtp] = useSubmitPaymentOtpMutation();
	const [verifyPayment] = useLazyVerifyPaymentQuery();
	const [fetchOpenPosPayment] = useLazyGetOpenPosMomoPaymentQuery();
	const [abandonPosPayment] = useAbandonPosMomoPaymentMutation();
	const [parkPosPayment] = useParkPosMomoPaymentMutation();

	const saleFace = toMoney(saleTotal);
	const creditAvailable = toMoney(availableStoreCredit);
	const storeCreditApplied = (() => {
		if (!customerId || creditAvailable <= 0.001) return 0;
		const raw = storeCreditInput.trim();
		if (raw === '') return 0;
		const n = Number(String(raw).replace(/,/g, ''));
		if (!Number.isFinite(n) || n <= 0) return 0;
		return toMoney(Math.min(n, creditAvailable, saleFace));
	})();
	const face = toMoney(Math.max(0, saleFace - storeCreditApplied));
	const percent = chargeSettings?.enabled ? Number(chargeSettings.percent) || 0 : 0;
	const priced = collectionCharge(face, percent, Boolean(chargeSettings?.enabled), feePayer);
	const fee = priced.fee;
	const chargeAmount = priced.charge;
	const isTelecel = network === 'vod';
	const momoChargeOpen = paymentType === 'Momo' && Boolean(transactionRef);
	const cardChargeOpen = paymentType === 'Card' && Boolean(transactionRef);
	const momoPaid = momoChargeOpen && chargePaid;
	const cardPaid = cardChargeOpen && chargePaid;
	const momoFailed = momoChargeOpen && chargeFailed && !chargePaid;
	const networkLabel = MOMO_NETWORK_OPTIONS.find((n) => n.provider === network)?.label || '';
	const numberDisplay =
		transNumber.length === 10
			? `${transNumber.slice(0, 3)} ${transNumber.slice(3, 6)} ${transNumber.slice(6)}`
			: transNumber;

	const tenderedParsed =
		amountTendered.trim() === '' ? null : Number(String(amountTendered).replace(/,/g, ''));
	const tenderedAmount =
		tenderedParsed != null && Number.isFinite(tenderedParsed) ? toMoney(tenderedParsed) : null;
	const changeAmount =
		tenderedAmount != null ? toMoney(Math.max(0, tenderedAmount - face)) : toMoney(0);
	const hasCustomerForCredit = Boolean(customerId);
	const cashIsPartialOrCredit = tenderedAmount != null && tenderedAmount + 0.001 < face;
	const cashTenderOk =
		tenderedAmount == null ||
		tenderedAmount + 0.001 >= face ||
		(tenderedAmount >= 0 && hasCustomerForCredit);
	const cashAmountPaid =
		tenderedAmount == null ? face : toMoney(Math.min(Math.max(0, tenderedAmount), face));

	const stopPolling = React.useCallback(() => {
		if (pollRef.current) {
			clearTimeout(pollRef.current);
			pollRef.current = null;
		}
	}, []);

	const requestClose = async (data: false | Record<string, unknown>) => {
		if (data === false && chargePaid && transactionRef) {
			const ok = await appConfirm({
				title: 'Close without completing?',
				message:
					'MoMo payment is already confirmed. Closing without completing leaves an unlinked payment.\n\nPrefer “Complete & print”, or “Park & serve next”.',
				cancelLabel: 'Keep open',
				confirmLabel: 'Close anyway',
				destructive: true
			});
			if (!ok) return;
		}
		stopPolling();
		handleClose(data);
	};

	React.useEffect(() => {
		if (!open) {
			setPaymentType('');
			setAmountTendered('');
			setStoreCreditInput('');
			setTransNumber('');
			setNetwork('mtn');
			setVoucher('');
			setOtp('');
			setOtpStep(false);
			setTransactionRef(null);
			setChargePaid(false);
			setChargeFailed(false);
			setStatusText('');
			setSending(false);
			setParking(false);
			setFeePayer(normalizeFeePayer(chargeSettings?.fee_payer));
			resumeAppliedRef.current = false;
			stopPolling();
		}
	}, [open, stopPolling, chargeSettings?.fee_payer]);

	React.useEffect(() => {
		return () => stopPolling();
	}, [stopPolling]);

	/** Resume a parked MoMo payment (from Pending MoMo page). */
	React.useEffect(() => {
		if (!open || !resumeMomo?.transactionRef || resumeAppliedRef.current) return;
		resumeAppliedRef.current = true;
		setPaymentType('Momo');
		setTransactionRef(resumeMomo.transactionRef);
		if (resumeMomo.phone) setTransNumber(String(resumeMomo.phone).replace(/\D/g, ''));
		if (resumeMomo.provider) setNetwork(resumeMomo.provider);
		if (resumeMomo.chargePaid) {
			setChargePaid(true);
			setStatusText(resumeMomo.statusText || 'Payment confirmed. Complete the sale.');
		} else {
			setChargePaid(false);
			setStatusText(
				resumeMomo.statusText ||
					'Waiting for MoMo approval. Tap Check status when the customer confirms.'
			);
			setOtpStep(true);
		}
	}, [open, resumeMomo]);

	const markPaid = React.useCallback(
		(ref: string, message = 'Payment confirmed.') => {
			stopPolling();
			setChargeFailed(false);
			setChargePaid(true);
			setTransactionRef(ref);
			setStatusText(message);
			dispatch(
				showMessage({
					message: paymentType === 'Card' ? 'Card payment confirmed' : 'MoMo payment confirmed'
				})
			);
		},
		[dispatch, paymentType, stopPolling]
	);

	const markFailed = React.useCallback(
		(ref: string, message?: string) => {
			stopPolling();
			setChargePaid(false);
			setChargeFailed(true);
			setOtpStep(false);
			setTransactionRef(ref);
			setStatusText(
				message ||
					(paymentType === 'Card'
						? 'Card payment failed. Create a new link or take cash.'
						: 'MoMo payment failed. Send again or take cash.')
			);
			dispatch(
				showMessage({
					message: paymentType === 'Card' ? 'Card payment failed' : 'MoMo payment failed',
					variant: 'error'
				})
			);
		},
		[dispatch, paymentType, stopPolling]
	);

	const startPolling = React.useCallback(
		(ref: string) => {
			stopPolling();
			const delaysMs = [10000, 5000, 5000, 10000, 10000, 10000, 10000, 20000, 20000, 20000, 20000, 20000, 20000];
			let step = 0;
			const tick = async () => {
				try {
					const res: any = await verifyPayment(ref).unwrap();
					const status = paymentGatewayStatus(res);
					if (isPaidStatus(status)) {
						markPaid(ref);
						return;
					}
					if (isFailedStatus(status)) {
						markFailed(ref, res?.display_text);
						return;
					}
				} catch {
					/* keep polling */
				}
				if (!pollRef.current) return;
				if (step >= delaysMs.length) {
					pollRef.current = null;
					setStatusText('Still waiting for approval. You can keep this open or tap Check status.');
					return;
				}
				pollRef.current = setTimeout(tick, delaysMs[step++]);
			};
			pollRef.current = setTimeout(tick, delaysMs[step++]);
		},
		[markFailed, markPaid, stopPolling, verifyPayment]
	);

	const applyInitiateResult = async (res: any) => {
		const ref = res?.transaction_ref || res?.data?.transaction_ref;
		if (!ref) {
			dispatch(showMessage({ message: 'No payment reference returned' }));
			return;
		}
		setTransactionRef(ref);

		if (res?.reused || isPaidStatus(paymentGatewayStatus(res))) {
			markPaid(
				ref,
				res?.display_text || 'Previous MoMo payment already confirmed. Complete the sale.'
			);
			return;
		}

		if (res?.resume) {
			setStatusText(
				res?.display_text ||
					'A MoMo prompt is already open. Ask the customer to approve it, or tap Check status.'
			);
			setOtpStep(true);
			startPolling(ref);
			return;
		}

		if (isTelecel && voucher.trim()) {
			setStatusText('Submitting Telecel voucher…');
			try {
				const otpRes: any = await submitOtp({
					reference: ref,
					otp: voucher.trim()
				}).unwrap();
				const otpStatus = paymentGatewayStatus(otpRes);
				if (isPaidStatus(otpStatus)) {
					markPaid(ref);
					return;
				}
				if (isFailedStatus(otpStatus)) {
					markFailed(ref, otpRes?.display_text);
					return;
				}
				setStatusText(otpRes?.display_text || 'Voucher submitted — waiting for confirmation…');
				startPolling(ref);
				return;
			} catch (otpErr: any) {
				dispatch(
					showMessage({
						message: otpErr?.data?.message || 'Voucher failed — you can retry below'
					})
				);
				setOtp(voucher.trim());
				setOtpStep(true);
				startPolling(ref);
				return;
			}
		}

		setStatusText(res?.display_text || 'Approve the MoMo prompt on the phone.');
		const status = paymentGatewayStatus(res);
		if (isPaidStatus(status)) {
			markPaid(ref);
		} else if (isFailedStatus(status)) {
			markFailed(ref, res?.display_text);
		} else {
			setOtpStep(true);
			startPolling(ref);
		}
	};

	const handleSend = async (opts?: { forceNew?: boolean }) => {
		if (!transNumber || transNumber.length < 10) {
			dispatch(showMessage({ message: 'Enter a full MoMo number (10 digits)' }));
			return;
		}
		if (isTelecel && !voucher.trim() && !opts?.forceNew) {
			dispatch(showMessage({ message: 'Enter the Telecel voucher (dial *110# to generate)' }));
			return;
		}
		if (face <= 0) {
			dispatch(
				showMessage({
					message:
						storeCreditApplied > 0.001
							? 'Store credit covers this sale — complete without MoMo'
							: 'Sale total must be greater than zero'
				})
			);
			return;
		}
		if (chargePaid && transactionRef) {
			dispatch(
				showMessage({
					message: 'MoMo already confirmed. Use Complete & print — do not send another charge.'
				})
			);
			return;
		}
		setSending(true);
		setChargeFailed(false);
		setStatusText(opts?.forceNew ? 'Starting a new MoMo prompt…' : 'Sending MoMo prompt…');
		try {
			const res: any = await initiatePayment({
				face_amount: face,
				payment_method: 'mobile_money',
				phone: transNumber,
				provider: network,
				source: 'pos_sale',
				payment_number: transNumber,
				force_new: Boolean(opts?.forceNew),
				fee_payer: feePayer
			}).unwrap();
			await applyInitiateResult(res);
		} catch (err: any) {
			dispatch(
				showMessage({
					message: err?.data?.message || err?.message || 'Could not start MoMo payment'
				})
			);
			setStatusText('');
		} finally {
			setSending(false);
		}
	};

	const handleCreateCardLink = async (opts?: { forceNew?: boolean }) => {
		if (face <= 0) {
			dispatch(
				showMessage({
					message:
						storeCreditApplied > 0.001
							? 'Store credit covers this sale — complete without a card link'
							: 'Sale total must be greater than zero'
				})
			);
			return;
		}
		if (chargePaid && transactionRef) {
			dispatch(showMessage({ message: 'Card payment already confirmed. Complete the sale.' }));
			return;
		}
		if (opts?.forceNew && transactionRef && !chargePaid) {
			const ok = await appConfirm({
				title: 'Create a new payment link?',
				message: 'The customer may still pay the previous link. Only continue if that link failed or they did not receive it.',
				confirmLabel: 'Create new link'
			});
			if (!ok) return;
		}
		setSending(true);
		setChargeFailed(false);
		setStatusText(opts?.forceNew ? 'Creating a new payment link…' : 'Creating payment link…');
		try {
			const res: any = await initiatePayment({
				face_amount: face,
				payment_method: 'card',
				source: 'pos_sale',
				force_new: Boolean(opts?.forceNew),
				fee_payer: feePayer,
				callback_url:
					typeof window !== 'undefined' ? `${window.location.origin}/payment/callback` : undefined
			}).unwrap();
			const ref = res?.transaction_ref || res?.data?.transaction_ref;
			const url = res?.redirect_url || res?.data?.redirect_url || null;
			if (!ref) {
				dispatch(showMessage({ message: 'No payment reference returned' }));
				setStatusText('');
				return;
			}
			setTransactionRef(ref);
			if (url) setCheckoutUrl(url);
			if (res?.reused || isPaidStatus(paymentGatewayStatus(res))) {
				markPaid(ref, res?.display_text || 'Previous card payment already confirmed. Complete the sale.');
				return;
			}
			setStatusText(res?.display_text || 'Share the link. This sale completes when the customer pays.');
			startPolling(ref);
		} catch (err: any) {
			const msg = String(err?.data?.message || err?.message || '');
			if (/already succeeded/i.test(msg) || err?.data?.code === 'PAYMENT_ALREADY_SUCCESS') {
				if (transactionRef) {
					markPaid(transactionRef, 'Card payment already confirmed. Complete the sale.');
				}
			} else {
				dispatch(showMessage({ message: msg || 'Could not create the payment link' }));
				setStatusText('');
			}
		} finally {
			setSending(false);
		}
	};

	const copyCheckoutLink = async () => {
		if (!checkoutUrl) return;
		try {
			await navigator.clipboard.writeText(checkoutUrl);
			dispatch(showMessage({ message: 'Payment link copied' }));
		} catch {
			dispatch(showMessage({ message: 'Could not copy the link', variant: 'error' }));
		}
	};

	const handleCancelAndSendAgain = async () => {
		if (chargePaid && transactionRef) {
			dispatch(
				showMessage({
					message:
						'Payment already succeeded. Complete the sale — a new Send would risk a double charge.'
				})
			);
			return;
		}
		if (!transactionRef) {
			void handleSend({ forceNew: true });
			return;
		}
		const ok = await appConfirm({
			title: 'Start a new MoMo prompt?',
			message: 'The customer may still approve the previous one. Only continue if that prompt failed or timed out.',
			confirmLabel: 'Send new prompt'
		});
		if (!ok) return;
		setSending(true);
		try {
			await abandonPosPayment({ reference: transactionRef }).unwrap();
		} catch (err: any) {
			const msg = String(err?.data?.message || err?.message || '');
			if (/already succeeded/i.test(msg) || err?.data?.code === 'PAYMENT_ALREADY_SUCCESS') {
				markPaid(transactionRef, 'MoMo already confirmed. Complete the sale.');
				setSending(false);
				return;
			}
		}
		stopPolling();
		setTransactionRef(null);
		setOtpStep(false);
		setOtp('');
		setStatusText('');
		setSending(false);
		await handleSend({ forceNew: true });
	};

	const handleOtp = async () => {
		if (!transactionRef || !otp) {
			dispatch(showMessage({ message: 'Enter the OTP from the network' }));
			return;
		}
		setSending(true);
		try {
			const res: any = await submitOtp({ reference: transactionRef, otp }).unwrap();
			const status = paymentGatewayStatus(res);
			if (isPaidStatus(status)) {
				markPaid(transactionRef);
			} else if (isFailedStatus(status)) {
				markFailed(transactionRef, res?.display_text);
			} else {
				setStatusText(res?.display_text || 'OTP submitted — waiting for confirmation…');
				startPolling(transactionRef);
			}
		} catch (err: any) {
			dispatch(showMessage({ message: err?.data?.message || 'OTP failed' }));
		} finally {
			setSending(false);
		}
	};

	const handleCheckStatus = async () => {
		if (!transactionRef) return;
		setSending(true);
		try {
			const res: any = await verifyPayment(transactionRef).unwrap();
			const status = paymentGatewayStatus(res);
			if (isPaidStatus(status)) {
				markPaid(transactionRef);
			} else if (isFailedStatus(status)) {
				markFailed(transactionRef, res?.display_text);
			} else {
				setStatusText(res?.display_text || `Still waiting (${status || 'pending'}).`);
			}
		} catch (err: any) {
			dispatch(showMessage({ message: err?.data?.message || 'Could not verify payment' }));
		} finally {
			setSending(false);
		}
	};

	const handleSave = () => {
		if (paymentType === 'Card') {
			if (face > 0.02 && (!chargePaid || !transactionRef)) {
				dispatch(showMessage({ message: 'Wait until the customer pays the link before completing' }));
				return;
			}
			requestClose({
				paymentType: face > 0.02 ? 'card' : 'cash',
				transNumber: '',
				payment_transaction_ref: face > 0.02 ? transactionRef : null,
				payment_method: face > 0.02 ? 'card' : 'cash',
				fee_amount: face > 0.02 ? fee : 0,
				charge_amount: face > 0.02 ? chargeAmount : 0,
				amount_paid: face > 0.02 ? face : 0,
				store_credit_applied: storeCreditApplied,
				payment_status:
					toMoney(Math.max(0, saleFace - (face > 0.02 ? face : 0) - storeCreditApplied)) <= 0.02
						? 1
						: 0
			});
			return;
		}
		if (paymentType === 'Momo') {
			if (face > 0.02 && (!chargePaid || !transactionRef)) {
				dispatch(showMessage({ message: 'Confirm MoMo payment with Send before saving' }));
				return;
			}
			requestClose({
				paymentType: face > 0.02 ? 'momo' : 'cash',
				transNumber: face > 0.02 ? transNumber : '',
				payment_transaction_ref: face > 0.02 ? transactionRef : null,
				payment_method: face > 0.02 ? 'momo' : 'cash',
				payment_number: face > 0.02 ? transNumber : null,
				fee_amount: face > 0.02 ? fee : 0,
				charge_amount: face > 0.02 ? chargeAmount : 0,
				amount_paid: face > 0.02 ? face : 0,
				store_credit_applied: storeCreditApplied,
				payment_status:
					toMoney(Math.max(0, saleFace - (face > 0.02 ? face : 0) - storeCreditApplied)) <= 0.02
						? 1
						: 0
			});
			return;
		}
		if (!paymentType) return;
		if (tenderedAmount != null && !cashTenderOk) {
			dispatch(
				showMessage({
					message: cashIsPartialOrCredit && !hasCustomerForCredit
						? 'Select a customer to sell on credit or accept a partial payment'
						: `Amount tendered must be at least the amount due (${formatGhs(face)}), or select a customer for partial/credit`
				})
			);
			return;
		}
		if (cashIsPartialOrCredit && !hasCustomerForCredit) {
			dispatch(
				showMessage({
					message: 'Select a customer to sell on credit or accept a partial payment'
				})
			);
			return;
		}
		const resolvedTendered = tenderedAmount != null ? tenderedAmount : face;
		const amountPaid = cashAmountPaid;
		const balanceDue = toMoney(Math.max(0, saleFace - amountPaid - storeCreditApplied));
		requestClose({
			paymentType: 'cash',
			transNumber: '',
			payment_method: 'cash',
			amount_tendered: resolvedTendered,
			change_amount: toMoney(Math.max(0, resolvedTendered - face)),
			amount_paid: amountPaid,
			store_credit_applied: storeCreditApplied,
			payment_status: balanceDue <= 0.02 ? 1 : amountPaid + storeCreditApplied <= 0.001 ? 0 : 2
		});
	};

	const handleParkAndServeNext = async () => {
		if (!transactionRef) {
			dispatch(showMessage({ message: 'Send MoMo first before parking' }));
			return;
		}
		const snapshot = getCartSnapshot?.();
		if (!snapshot?.products?.length) {
			dispatch(showMessage({ message: 'Cart is empty — nothing to park' }));
			return;
		}
		setParking(true);
		try {
			await parkPosPayment({
				reference: transactionRef,
				cart_snapshot: {
					...snapshot,
					provider: network,
					payment_number: transNumber
				}
			}).unwrap();
			stopPolling();
			handleClose({
				parked: true,
				payment_transaction_ref: transactionRef,
				chargePaid,
				transNumber
			});
		} catch (err: any) {
			dispatch(
				showMessage({
					message: err?.data?.message || err?.message || 'Could not park payment'
				})
			);
		} finally {
			setParking(false);
		}
	};

	React.useEffect(() => {
		if (!open || paymentType !== 'Momo' || face <= 0 || transNumber.length < 10 || chargePaid) {
			return;
		}
		let cancelled = false;
		(async () => {
			try {
				const openPay: any = await fetchOpenPosPayment({
					face_amount: face,
					phone: transNumber
				}).unwrap();
				if (cancelled || !openPay?.transaction_ref) return;
				if (openPay.reuse_mode === 'success') {
					markPaid(
						openPay.transaction_ref,
						'Found a confirmed MoMo payment for this amount. Complete the sale.'
					);
				} else if (openPay.reuse_mode === 'pending' && !transactionRef) {
					setTransactionRef(openPay.transaction_ref);
					setOtpStep(true);
					setStatusText('Open MoMo payment found — waiting for customer approval.');
					startPolling(openPay.transaction_ref);
				}
			} catch {
				/* ignore lookup errors */
			}
		})();
		return () => {
			cancelled = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open, paymentType, face, transNumber]);

	return (
		<Dialog
			open={open}
			onClose={() => requestClose(false)}
			aria-labelledby="alert-dialog-title"
			aria-describedby="alert-dialog-description"
			fullWidth
			maxWidth="xs"
		>
			<DialogTitle id="alert-dialog-title">Make Payment</DialogTitle>
			<DialogContent>
				{!momoChargeOpen && !cardChargeOpen ? (
					<DialogContentText>Specify the mode of payment for this transaction</DialogContentText>
				) : null}

				{!momoChargeOpen && !cardChargeOpen ? (
				<Autocomplete
					className="my-4 w-full"
					fullWidth
					options={['Cash', 'Momo', 'Card']}
					value={paymentType as string}
					onChange={(_event, newValue) => {
						if (chargePaid && transactionRef) {
							dispatch(
								showMessage({
									message: 'MoMo already confirmed for this sale. Complete it first.'
								})
							);
							return;
						}
						setPaymentType(newValue || '');
						setAmountTendered('');
						setChargePaid(false);
						setCheckoutUrl(null);
						setTransactionRef(null);
						setOtpStep(false);
						stopPolling();
					}}
					renderInput={(params) => (
						<TextField
							{...params}
							placeholder="Select payment mode"
							label="Payment"
							variant="outlined"
							InputLabelProps={{ shrink: true }}
						/>
					)}
				/>
				) : null}

				{!momoChargeOpen && creditAvailable > 0.001 ? (
					<Box className="mb-3 rounded border border-gray-200 p-3 dark:border-gray-700">
						<Box className="mb-2 flex justify-between text-sm">
							<span>Store credit available</span>
							<strong>{formatGhs(creditAvailable)}</strong>
						</Box>
						<TextField
							fullWidth
							label="Apply store credit"
							placeholder="0.00"
							type="number"
							inputProps={{ min: 0, step: '0.01' }}
							value={storeCreditInput}
							onChange={(e) => setStoreCreditInput(e.target.value)}
							helperText={
								storeCreditApplied > 0.001
									? `Applying ${formatGhs(storeCreditApplied)} · due ${formatGhs(face)}`
									: 'Optional. Reduces cash/MoMo due.'
							}
							InputLabelProps={{ shrink: true }}
							sx={{ mb: 1 }}
						/>
						<Button
							size="small"
							variant="outlined"
							onClick={() =>
								setStoreCreditInput(Math.min(creditAvailable, saleFace).toFixed(2))
							}
						>
							Use max
						</Button>
					</Box>
				) : null}

				{paymentType === 'Cash' && (
					<Box className="mb-2">
						<Box className="mb-3 rounded border border-gray-200 p-3 dark:border-gray-700">
							<Box className="flex justify-between text-sm">
								<span>Sale total</span>
								<strong>{formatGhs(saleFace)}</strong>
							</Box>
							{storeCreditApplied > 0.001 ? (
								<Box className="mt-1 flex justify-between text-sm text-gray-600">
									<span>After store credit</span>
									<strong>{formatGhs(face)}</strong>
								</Box>
							) : null}
							<Box className="mt-1 flex justify-between text-sm text-gray-600">
								<span>Change</span>
								<strong>{formatGhs(changeAmount)}</strong>
							</Box>
						</Box>
						<TextField
							fullWidth
							label="Amount tendered"
							placeholder={face.toFixed(2)}
							type="number"
							inputProps={{ min: 0, step: '0.01' }}
							value={amountTendered}
							onChange={(e) => setAmountTendered(e.target.value)}
							helperText={
								!cashTenderOk
									? cashIsPartialOrCredit && !hasCustomerForCredit
										? 'Select a customer for partial or on-credit sales'
										: `Must be at least ${formatGhs(face)}, or select a customer for credit`
									: cashIsPartialOrCredit && hasCustomerForCredit
										? cashAmountPaid <= 0.001
											? `On credit — balance ${formatGhs(face)}`
											: `Partial — paid ${formatGhs(cashAmountPaid)}, balance ${formatGhs(face - cashAmountPaid)}`
										: amountTendered.trim() === ''
											? 'Leave blank for exact amount. Enter less (with customer) for partial/credit.'
											: `Change due: ${formatGhs(changeAmount)}`
							}
							error={!cashTenderOk}
							InputLabelProps={{ shrink: true }}
							sx={{ mb: 1 }}
						/>
						<Box className="mb-2 flex gap-2">
							<Button
								size="small"
								variant="outlined"
								onClick={() => setAmountTendered(face.toFixed(2))}
							>
								Exact
							</Button>
							<Button
								size="small"
								variant="outlined"
								disabled={!hasCustomerForCredit}
								onClick={() => setAmountTendered('0')}
							>
								On credit
							</Button>
						</Box>
					</Box>
				)}

				{paymentType === 'Card' && (
					<Box>
						{cardChargeOpen ? (
							<Box
								className="mb-3 mt-2 rounded-lg border p-4"
								sx={{
									borderColor: cardPaid ? 'success.main' : chargeFailed ? 'error.main' : 'divider',
									bgcolor: cardPaid
										? 'rgba(16,185,129,0.08)'
										: chargeFailed
											? 'rgba(239,68,68,0.08)'
											: 'action.hover'
								}}
							>
								<Box className="flex items-center gap-2">
									{cardPaid ? (
										<FuseSvgIcon size={22} sx={{ color: 'success.main' }}>
											heroicons-outline:check-circle
										</FuseSvgIcon>
									) : chargeFailed ? (
										<FuseSvgIcon size={22} sx={{ color: 'error.main' }}>
											heroicons-outline:x-circle
										</FuseSvgIcon>
									) : (
										<CircularProgress size={18} />
									)}
									<Typography className="font-semibold">
										{cardPaid
											? 'Payment received'
											: chargeFailed
												? 'Payment failed'
												: 'Waiting for the customer to pay'}
									</Typography>
								</Box>
								<Typography className="mt-3 text-3xl font-bold">{formatGhs(chargeAmount)}</Typography>
								<Typography variant="caption" color="text.secondary">
									{fee > 0 && feePayer === 'customer'
										? `Sale ${formatGhs(face)} + platform charge ${formatGhs(fee)}`
										: `Sale ${formatGhs(face)}`}
								</Typography>
								{checkoutUrl ? (
									<TextField
										fullWidth
										label="Payment link"
										value={checkoutUrl}
										InputProps={{ readOnly: true }}
										sx={{ mt: 2 }}
									/>
								) : null}
								{statusText ? (
									<Typography variant="caption" color="text.secondary" display="block" className="mt-2">
										{statusText}
									</Typography>
								) : null}
								<Typography variant="caption" color="text.disabled" display="block" className="mt-2">
									Ref: {transactionRef}
								</Typography>
								{!cardPaid && checkoutUrl ? (
									<Box className="mt-3 flex gap-2">
										<Button variant="outlined" onClick={copyCheckoutLink}>
											Copy link
										</Button>
										<Button
											variant="outlined"
											component="a"
											href={`https://wa.me/?text=${encodeURIComponent(`Pay ${formatGhs(chargeAmount)} with this link: ${checkoutUrl}`)}`}
											target="_blank"
											rel="noreferrer"
										>
											Share
										</Button>
									</Box>
								) : null}
							</Box>
						) : (
							<>
								<Box className="mb-3 rounded border border-gray-200 p-3 dark:border-gray-700">
									<Typography variant="caption" color="text.secondary" display="block" className="mb-1">
										Who pays the {percent || 2}% collection fee
									</Typography>
									<ToggleButtonGroup
										exclusive
										fullWidth
										size="small"
										value={feePayer}
										onChange={(_e, value) => {
											if (value) setFeePayer(normalizeFeePayer(value));
										}}
									>
										<ToggleButton value="customer">Customer</ToggleButton>
										<ToggleButton value="shop">Shop</ToggleButton>
									</ToggleButtonGroup>
									<Box className="mt-3 flex justify-between text-sm">
										<span>Customer pays</span>
										<strong>{formatGhs(chargeAmount)}</strong>
									</Box>
								</Box>
								<Button
									fullWidth
									variant="contained"
									color="secondary"
									disabled={sending || face <= 0}
									onClick={() => handleCreateCardLink()}
								>
									{sending ? <CircularProgress size={18} color="inherit" /> : 'Create payment link'}
								</Button>
							</>
						)}
						{transactionRef && !chargePaid ? (
							<Box className="mt-2 mb-2 flex flex-col gap-1">
								<Button fullWidth variant="text" disabled={sending} onClick={handleCheckStatus}>
									Check status
								</Button>
								<Button
									fullWidth
									variant="text"
									color="inherit"
									disabled={sending}
									onClick={() => handleCreateCardLink({ forceNew: true })}
								>
									Create a new link
								</Button>
							</Box>
						) : null}
					</Box>
				)}

				{paymentType === 'Momo' && (
					<Box>
						{momoChargeOpen ? (
							<Box
								className="mb-3 mt-2 rounded-lg border p-4"
								sx={{
									borderColor: momoPaid
										? 'success.main'
										: momoFailed
											? 'error.main'
											: 'divider',
									bgcolor: momoPaid
										? 'rgba(16,185,129,0.08)'
										: momoFailed
											? 'rgba(239,68,68,0.08)'
											: 'action.hover'
								}}
							>
								<Box className="flex items-center gap-2">
									{momoPaid ? (
										<FuseSvgIcon size={22} sx={{ color: 'success.main' }}>
											heroicons-outline:check-circle
										</FuseSvgIcon>
									) : momoFailed ? (
										<FuseSvgIcon size={22} sx={{ color: 'error.main' }}>
											heroicons-outline:x-circle
										</FuseSvgIcon>
									) : (
										<CircularProgress size={18} />
									)}
									<Typography
										className="font-semibold"
										sx={{
											color: momoPaid
												? 'success.main'
												: momoFailed
													? 'error.main'
													: 'text.primary'
										}}
									>
										{momoPaid
											? 'Payment received'
											: momoFailed
												? 'Payment failed'
												: 'Waiting for the customer to approve'}
									</Typography>
								</Box>
								<Typography className="mt-3 text-3xl font-bold">{formatGhs(chargeAmount)}</Typography>
								<Typography variant="caption" color="text.secondary">
									{fee > 0 && feePayer === 'customer'
										? `Sale ${formatGhs(face)} + platform charge ${formatGhs(fee)}`
										: fee > 0
											? `Sale ${formatGhs(face)} · ${formatGhs(fee)} from shop withdrawal`
											: `Sale ${formatGhs(face)}`}
								</Typography>
								<Box className="my-3 border-t" sx={{ borderColor: 'divider' }} />
								<Typography variant="body2">
									{[networkLabel, numberDisplay].filter(Boolean).join(' · ')}
								</Typography>
								{!momoPaid && statusText ? (
									<Typography variant="caption" color="text.secondary" display="block" className="mt-2">
										{statusText}
									</Typography>
								) : null}
								<Typography variant="caption" color="text.disabled" display="block" className="mt-2">
									Ref: {transactionRef}
								</Typography>
							</Box>
						) : (
						<>
						<Box className="mb-3 rounded border border-gray-200 p-3 dark:border-gray-700">
							<Typography variant="caption" color="text.secondary" display="block" className="mb-1">
								Who pays the {percent || 2}% collection fee
							</Typography>
							<ToggleButtonGroup
								exclusive
								fullWidth
								size="small"
								value={feePayer}
								onChange={(_e, value) => {
									if (value) setFeePayer(normalizeFeePayer(value));
								}}
								disabled={chargePaid || Boolean(transactionRef)}
							>
								<ToggleButton value="customer">Customer</ToggleButton>
								<ToggleButton value="shop">Shop</ToggleButton>
							</ToggleButtonGroup>
							<Box className="mt-3 flex justify-between text-sm">
								<span>Sale total</span>
								<strong>{formatGhs(face)}</strong>
							</Box>
							{fee > 0 && (
								<Box className="mt-1 flex justify-between text-sm text-gray-600">
									<span>
										{feePayer === 'shop'
											? `Shop pays ${percent}% (from withdrawal)`
											: `Platform charge (${percent}%)`}
									</span>
									<strong>{formatGhs(fee)}</strong>
								</Box>
							)}
							<Box className="mt-2 flex justify-between border-t border-gray-100 pt-2 text-base">
								<span>Customer pays</span>
								<strong>{formatGhs(chargeAmount)}</strong>
							</Box>
						</Box>

						<TextField
							className="mt-2 w-full"
							placeholder="Momo number"
							label="Momo"
							variant="outlined"
							value={transNumber}
							disabled={chargePaid || Boolean(transactionRef)}
							onChange={(event) => {
								const newValue = event.target.value.replace(/\D/g, '').slice(0, 10);
								setTransNumber(newValue);
							}}
							InputLabelProps={{ shrink: true }}
						/>

						<TextField
							select
							fullWidth
							className="mt-3"
							label="Network"
							value={network}
							disabled={chargePaid || Boolean(transactionRef)}
							onChange={(e) => {
								setNetwork(e.target.value);
								setVoucher('');
								setOtp('');
								setOtpStep(false);
							}}
						>
							{MOMO_NETWORK_OPTIONS.map((n) => (
								<MenuItem key={n.provider} value={n.provider}>
									{n.label}
								</MenuItem>
							))}
						</TextField>
						</>
						)}

						{isTelecel && !chargePaid && !transactionRef && (
							<TextField
								className="mt-3 w-full"
								label="Voucher"
								placeholder="Dial *110# to generate"
								helperText="Telecel Cash voucher required before Send"
								variant="outlined"
								value={voucher}
								onChange={(e) => setVoucher(e.target.value)}
								InputLabelProps={{ shrink: true }}
							/>
						)}

						{!chargePaid && !transactionRef && (
							<Button
								className="my-4 w-full"
								variant="contained"
								color="secondary"
								disabled={
									sending ||
									transNumber.length < 10 ||
									(isTelecel && !voucher.trim())
								}
								onClick={() => handleSend()}
								size={isMobile ? 'small' : 'medium'}
							>
								{sending ? <CircularProgress size={20} color="inherit" /> : <span>Send</span>}
							</Button>
						)}

						{otpStep && !chargePaid && !chargeFailed && (
							<Box className="mb-2 mt-3">
								<TextField
									fullWidth
									label={isTelecel ? 'Voucher / OTP' : 'OTP (only if asked)'}
									value={otp}
									onChange={(e) => setOtp(e.target.value)}
									className="mb-2"
									helperText={
										isTelecel
											? 'Re-enter voucher if the first submit failed'
											: 'Usually the customer just approves the prompt on their phone. Enter a code here only if they receive an OTP by SMS instead.'
									}
								/>
								<Button
									fullWidth
									variant="outlined"
									disabled={sending || !otp.trim()}
									onClick={handleOtp}
								>
									{isTelecel ? 'Submit voucher' : 'Submit OTP'}
								</Button>
							</Box>
						)}

						{transactionRef && !chargePaid && (
							<Box className="mt-2 mb-2 flex flex-col gap-1">
								<Button fullWidth variant="text" disabled={sending} onClick={handleCheckStatus}>
									Check status
								</Button>
								{!chargeFailed ? (
								<Button
									fullWidth
									variant="outlined"
									color="secondary"
									disabled={sending || parking}
									onClick={handleParkAndServeNext}
								>
									{parking ? <CircularProgress size={18} color="inherit" /> : 'Park & serve next'}
								</Button>
								) : null}
								<Button
									fullWidth
									variant="text"
									color="inherit"
									disabled={sending || parking}
									onClick={handleCancelAndSendAgain}
								>
									Cancel &amp; send again
								</Button>
							</Box>
						)}

						{!transactionRef && statusText ? (
							<Alert severity="info" className="mb-2">
								{statusText}
							</Alert>
						) : null}
					</Box>
				)}
			</DialogContent>
			{momoPaid || cardPaid ? (
				<DialogActions sx={{ flexDirection: 'column', alignItems: 'stretch', gap: 1, px: 3, pb: 3 }}>
					<Button variant="contained" color="secondary" size="large" fullWidth onClick={handleSave}>
						{completeLabel}
					</Button>
				</DialogActions>
			) : !momoChargeOpen && !cardChargeOpen ? (
				<DialogActions>
					<Button onClick={() => requestClose(false)}>Cancel</Button>
					<Button
						variant="outlined"
						color="secondary"
						disabled={
							!paymentType ||
							(paymentType === 'Momo' && !chargePaid) ||
							(paymentType === 'Card' && !chargePaid) ||
							(paymentType === 'Cash' && !cashTenderOk)
						}
						onClick={handleSave}
					>
						<span>{completeLabel}</span>
					</Button>
				</DialogActions>
			) : null}
		</Dialog>
	);
}
