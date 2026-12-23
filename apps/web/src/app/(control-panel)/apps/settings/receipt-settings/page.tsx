'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import InputAdornment from '@mui/material/InputAdornment';
import FormControlLabel from '@mui/material/FormControlLabel';
import Paper from '@mui/material/Paper';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import PermissionGate from '@auth/PermissionGate';
import FeatureUnavailable from '../../../parity/FeatureUnavailable';
import { useGetReceiptSettingsQuery, useUpdateReceiptSettingsMutation } from '../../../parity/ParityApi';
import {
	getPrintAgentHealthUrl,
	getPrintAgentPairUrl,
	getPrintAgentPrintUrl,
	loadPrintAgentConfig,
	loadShowInvoiceAfterSale,
	normalizePrintAgentHost,
	normalizePrintAgentPort,
	printAgentFetch,
	printAgentHeaders,
	savePrintAgentConfig,
	saveShowInvoiceAfterSale
} from '@/utils/printAgent';
import {
	fetchPrintAgentManifest,
	formatPrintAgentBytes,
	printAgentMacInstallCommandUrl,
	printAgentMacTerminalCommand,
	PRINT_AGENT_ZADIG_URL,
	type PrintAgentManifest
} from '@/utils/printAgentDownloads';
import {
	DEFAULT_INVOICE_PREFIX,
	DEFAULT_INVOICE_REGISTER_CODE,
	DEFAULT_INVOICE_NEXT_NUMBER,
	formatInvoiceNumber,
	loadInvoiceNumberingConfig,
	normalizeInvoicePrefix,
	normalizeInvoiceRegisterCode,
	normalizeInvoiceNextNumber,
	peekNextInvoiceNumber,
	saveInvoiceNumberingConfig
} from '@/utils/invoiceNumbering';

type SectionCardProps = {
	title: string;
	subtitle?: string;
	icon: string;
	children: ReactNode;
	action?: ReactNode;
};

function OsMark({ children }: { children: ReactNode }) {
	return (
		<Box
			component="svg"
			viewBox="0 0 24 24"
			aria-hidden
			sx={{ width: 18, height: 18, display: 'block' }}
		>
			{children}
		</Box>
	);
}

function WindowsMark() {
	return (
		<OsMark>
			<path
				fill="currentColor"
				d="M3.2 5.35 10.55 4.3v7.05H3.2V5.35Zm8.05-1.2L20.8 3v8.35h-9.55V4.15ZM3.2 12.65h7.35v7.05L3.2 18.6v-5.95Zm8.05 0H20.8V21l-9.55-1.15v-7.2Z"
			/>
		</OsMark>
	);
}

function AppleMark() {
	return (
		<OsMark>
			<path
				fill="currentColor"
				d="M16.2 12.55c.03 2.35 2.06 3.13 2.09 3.14-.02.06-.33 1.12-1.08 2.21-.65.95-1.32 1.9-2.38 1.92-1.04.02-1.38-.62-2.57-.62-1.2 0-1.57.6-2.56.64-1.02.04-1.8-1.03-2.45-1.97-1.34-1.93-2.36-5.46-.98-7.84.68-1.18 1.9-1.92 3.21-1.94 1-.02 1.95.67 2.58.67.62 0 1.79-.83 3.02-.71.51.02 1.96.21 2.89 1.57-.07.05-1.73 1.01-1.77 3.03ZM14.85 6.6c.54-.66.9-1.57.8-2.48-.78.03-1.72.52-2.27 1.17-.5.58-.93 1.5-.81 2.39.87.07 1.75-.44 2.28-1.08Z"
			/>
		</OsMark>
	);
}

function SectionCard({ title, subtitle, icon, children, action }: SectionCardProps) {
	return (
		<Paper
			elevation={0}
			variant="outlined"
			sx={{
				borderRadius: 3,
				overflow: 'hidden',
				borderColor: 'divider'
			}}
		>
			<Box
				className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5"
				sx={{
					borderBottom: '1px solid',
					borderColor: 'divider',
					bgcolor: (theme) =>
						alpha(theme.palette.background.default, theme.palette.mode === 'dark' ? 0.5 : 0.85)
				}}
			>
				<Box className="flex min-w-0 items-start gap-2.5">
					<Box
						className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
						sx={{ bgcolor: (theme) => alpha(theme.palette.primary.main, 0.1) }}
					>
						<FuseSvgIcon size={20} color="primary">
							{icon}
						</FuseSvgIcon>
					</Box>
					<Box className="min-w-0">
						<Typography variant="subtitle1" fontWeight={700}>
							{title}
						</Typography>
						{subtitle ? (
							<Typography variant="body2" color="text.secondary" className="mt-0.5">
								{subtitle}
							</Typography>
						) : null}
					</Box>
				</Box>
				{action}
			</Box>
			<Box className="p-4 sm:p-5">{children}</Box>
		</Paper>
	);
}

type AgentStatus = 'idle' | 'testing' | 'ok' | 'ok-no-printer' | 'error';

export default function ReceiptSettingsPage() {
	const { data, isLoading: loadingSettings } = useGetReceiptSettingsQuery();
	const [updateReceiptSettings, { isLoading: saving }] = useUpdateReceiptSettingsMutation();
	const initialCompany = useMemo(() => data?.receiptCompanyName || '', [data]);

	const [companyName, setCompanyName] = useState(initialCompany);
	const [invoicePrefix, setInvoicePrefix] = useState(DEFAULT_INVOICE_PREFIX);
	const [invoiceRegister, setInvoiceRegister] = useState(DEFAULT_INVOICE_REGISTER_CODE);
	const [invoiceNext, setInvoiceNext] = useState(String(DEFAULT_INVOICE_NEXT_NUMBER));
	const [printHost, setPrintHost] = useState('127.0.0.1');
	const [printPort, setPrintPort] = useState('3001');
	const [printKey, setPrintKey] = useState('');
	const [printTwoCopies, setPrintTwoCopies] = useState(false);
	const [showInvoiceAfterSale, setShowInvoiceAfterSale] = useState(true);
	const [pairing, setPairing] = useState(false);
	const [agentStatus, setAgentStatus] = useState<AgentStatus>('idle');
	const [statusMessage, setStatusMessage] = useState('');
	const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
	const [dirty, setDirty] = useState(false);
	const [printManifest, setPrintManifest] = useState<PrintAgentManifest | null>(null);
	const [macCmdCopied, setMacCmdCopied] = useState(false);
	const [checkoutOs, setCheckoutOs] = useState<'windows' | 'mac' | 'other'>('other');
	const [showOtherPrintPlatform, setShowOtherPrintPlatform] = useState(false);

	useEffect(() => {
		setCompanyName(initialCompany);
	}, [initialCompany]);

	useEffect(() => {
		let cancelled = false;
		fetchPrintAgentManifest().then((manifest) => {
			if (!cancelled) setPrintManifest(manifest);
		});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		const ua = navigator.userAgent || '';
		const hint = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || '';
		const platform = `${hint} ${navigator.platform || ''} ${ua}`;
		if (/Android|iPhone|iPad|iPod/i.test(ua)) setCheckoutOs('other');
		else if (/Win/i.test(platform)) setCheckoutOs('windows');
		else if (/Mac/i.test(platform)) setCheckoutOs('mac');
		else setCheckoutOs('other');
	}, []);

	const macTerminalCommand =
		printManifest?.macos_terminal_command || printAgentMacTerminalCommand();

	const copyMacTerminalCommand = async () => {
		try {
			await navigator.clipboard.writeText(macTerminalCommand);
			setMacCmdCopied(true);
			window.setTimeout(() => setMacCmdCopied(false), 2000);
		} catch {
			setMacCmdCopied(false);
		}
	};

	useEffect(() => {
		const cfg = loadPrintAgentConfig();
		setPrintHost(cfg.host);
		setPrintPort(String(cfg.port));
		setPrintKey(cfg.key);
		setPrintTwoCopies(cfg.copies === 2);
		setShowInvoiceAfterSale(loadShowInvoiceAfterSale());
		const inv = loadInvoiceNumberingConfig();
		setInvoicePrefix(inv.prefix);
		setInvoiceRegister(inv.registerCode);
		setInvoiceNext(String(inv.nextNumber));
	}, []);

	const markDirty = () => {
		setDirty(true);
		setSaveMessage(null);
	};

	const invoicePreview = formatInvoiceNumber({
		prefix: invoicePrefix,
		registerCode: invoiceRegister,
		number: invoiceNext
	});

	const onSave = async (e: React.FormEvent) => {
		e.preventDefault();
		const host = normalizePrintAgentHost(printHost);
		if (!host) {
			setSaveMessage({ type: 'error', text: 'Enter the LAN IP of the computer running Shopynn Print.' });
			return;
		}
		const register = normalizeInvoiceRegisterCode(invoiceRegister);
		if (!register) {
			setSaveMessage({
				type: 'error',
				text: 'Register code is required (1–4 letters or digits, e.g. A, T1, W).'
			});
			return;
		}

		try {
			await updateReceiptSettings({ receiptCompanyName: companyName.trim() }).unwrap();
			const saved = savePrintAgentConfig({ host, port: printPort, key: printKey, copies: printTwoCopies ? 2 : 1 });
			saveShowInvoiceAfterSale(showInvoiceAfterSale);
			setPrintHost(saved.host);
			setPrintPort(String(saved.port));
			const invSaved = saveInvoiceNumberingConfig({
				prefix: normalizeInvoicePrefix(invoicePrefix),
				registerCode: register,
				nextNumber: normalizeInvoiceNextNumber(invoiceNext)
			});
			setInvoicePrefix(invSaved.prefix);
			setInvoiceRegister(invSaved.registerCode);
			setInvoiceNext(String(invSaved.nextNumber));
			setDirty(false);
			setSaveMessage({ type: 'success', text: 'Invoice & receipt settings saved.' });
		} catch (err) {
			setSaveMessage({
				type: 'error',
				text: err instanceof Error ? err.message : 'Could not save settings.'
			});
		}
	};

	const onTestPrintAgent = async () => {
		const host = normalizePrintAgentHost(printHost);
		if (!host) {
			setAgentStatus('error');
			setStatusMessage('Enter a host / IP before testing.');
			return;
		}

		const cfg = savePrintAgentConfig({ host, port: printPort, key: printKey, copies: printTwoCopies ? 2 : 1 });
		setPrintHost(cfg.host);
		setPrintPort(String(cfg.port));
		setAgentStatus('testing');
		setStatusMessage('');

		try {
			const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
			const timer = window.setTimeout(() => controller?.abort(), 5000);
			const res = await printAgentFetch(getPrintAgentHealthUrl(cfg), {
				method: 'GET',
				headers: printAgentHeaders(cfg),
				signal: controller?.signal
			});
			window.clearTimeout(timer);
			const body = (await res.json().catch(() => ({}))) as {
				message?: string;
				printer_connected?: boolean;
				printer_error?: string | null;
				pairing_required?: boolean;
				key_valid?: boolean | null;
			};

			if (!res.ok) {
				setAgentStatus('error');
				setStatusMessage(body.message || `Agent returned HTTP ${res.status}.`);
				return;
			}

			if (!body.printer_connected && body.printer_error) {
				setAgentStatus('error');
				setStatusMessage(body.printer_error);
				return;
			}

			if (body.pairing_required && body.key_valid !== true) {
				setAgentStatus('error');
				setStatusMessage(
					body.key_valid === false
						? 'Agent reachable, but the pairing code is wrong. Click “Print pairing code” and enter the code from the receipt.'
						: 'Agent reachable, but not paired. Click “Print pairing code” and enter the code from the receipt.'
				);
				return;
			}

			if (body.printer_connected) {
				setAgentStatus('ok');
				setStatusMessage('Connected — USB printer detected.');
			} else {
				setAgentStatus('ok-no-printer');
				setStatusMessage('Connected — agent is reachable, but no USB printer was detected yet.');
			}
		} catch (err) {
			const aborted = err instanceof DOMException && err.name === 'AbortError';
			setAgentStatus('error');
			setStatusMessage(
				aborted
					? 'Timed out. Check Wi‑Fi, firewall, and that Shopynn Print is running on this host.'
					: err instanceof Error
						? err.message
						: 'Could not reach the print agent.'
			);
		}
	};

	const onPrintPairingCode = async () => {
		const host = normalizePrintAgentHost(printHost);
		if (!host) {
			setAgentStatus('error');
			setStatusMessage('Enter a host / IP first.');
			return;
		}
		setPairing(true);
		try {
			const res = await printAgentFetch(
				getPrintAgentPairUrl({ host, port: normalizePrintAgentPort(printPort), key: '' }),
				{ method: 'POST' }
			);
			const body = (await res.json().catch(() => ({}))) as { message?: string };
			setAgentStatus(res.ok ? 'idle' : 'error');
			setStatusMessage(body.message || (res.ok ? 'Pairing code printed.' : `Agent returned HTTP ${res.status}.`));
		} catch (err) {
			setAgentStatus('error');
			setStatusMessage(err instanceof Error ? err.message : 'Could not reach the print agent.');
		} finally {
			setPairing(false);
		}
	};

	const statusChip =
		agentStatus === 'ok' ? (
			<Chip size="small" color="success" label="Printer ready" />
		) : agentStatus === 'ok-no-printer' ? (
			<Chip size="small" color="warning" label="Agent OK" />
		) : agentStatus === 'error' ? (
			<Chip size="small" color="error" label="Not reachable" />
		) : agentStatus === 'testing' ? (
			<Chip size="small" label="Testing…" />
		) : (
			<Chip size="small" variant="outlined" label="Not tested" />
		);

	const endpointPreview = getPrintAgentPrintUrl({
		host: normalizePrintAgentHost(printHost) || '127.0.0.1',
		port: normalizePrintAgentPort(printPort),
		key: ''
	});

	return (
		<PermissionGate
			requiredPermissions={['receipt_settings.view', 'settings.view']}
			fallback={
				<FeatureUnavailable
					title="Invoice & Receipt"
					message="You do not have access to receipt settings."
				/>
			}
		>
			<Box
				component="form"
				onSubmit={onSave}
				className="flex w-full max-w-3xl flex-col gap-6"
			>
				<Box>
					<Typography className="text-xl font-semibold">Invoice & Receipt</Typography>
					<Typography color="text.secondary" className="mt-1">
						Configure how invoices and thermal receipts appear, and connect the on‑prem print agent.
					</Typography>
				</Box>

				{saveMessage ? (
					<Alert
						severity={saveMessage.type}
						onClose={() => setSaveMessage(null)}
						sx={{ borderRadius: 2 }}
					>
						{saveMessage.text}
					</Alert>
				) : null}

				<SectionCard
					title="Invoice numbering"
					subtitle="Stored on this browser/device so offline sales stay unique. Use a different register code on each till."
					icon="heroicons-outline:hashtag"
				>
					<Box className="grid gap-4 sm:grid-cols-3">
						<TextField
							fullWidth
							label="Prefix"
							placeholder="INV"
							value={invoicePrefix}
							disabled={saving}
							onChange={(e) => {
								setInvoicePrefix(e.target.value.toUpperCase());
								markDirty();
							}}
							inputProps={{ maxLength: 8 }}
						/>
						<TextField
							fullWidth
							label="Register code"
							placeholder="W"
							value={invoiceRegister}
							disabled={saving}
							onChange={(e) => {
								setInvoiceRegister(normalizeInvoiceRegisterCode(e.target.value));
								markDirty();
							}}
							helperText="1–4 letters/digits (e.g. A, T1)"
							inputProps={{ maxLength: 4 }}
						/>
						<TextField
							fullWidth
							label="Next number"
							placeholder="1001"
							value={invoiceNext}
							disabled={saving}
							onChange={(e) => {
								setInvoiceNext(e.target.value.replace(/[^0-9]/g, ''));
								markDirty();
							}}
							inputProps={{ inputMode: 'numeric' }}
						/>
					</Box>
					<Typography variant="body2" color="text.secondary" className="mt-3">
						Next invoice: <strong>{invoicePreview || peekNextInvoiceNumber()}</strong>
					</Typography>
				</SectionCard>

				<SectionCard
					title="Receipt branding"
					subtitle="Shown on printed invoices and thermal receipts."
					icon="heroicons-outline:document-text"
				>
					<TextField
						fullWidth
						label="Company name on receipt"
						placeholder="e.g. Shopynn Test Store"
						value={companyName}
						disabled={loadingSettings || saving}
						onChange={(e) => {
							setCompanyName(e.target.value);
							markDirty();
						}}
						helperText="Leave blank to use your store name from account settings."
						InputProps={{
							startAdornment: (
								<InputAdornment position="start">
									<FuseSvgIcon size={20}>heroicons-outline:building-storefront</FuseSvgIcon>
								</InputAdornment>
							)
						}}
					/>
				</SectionCard>

				<SectionCard
					title="Receipt copies"
					subtitle="Print a customer copy and a shop copy together, each cut separately."
					icon="heroicons-outline:document-duplicate"
				>
					<FormControlLabel
						control={
							<Switch
								checked={printTwoCopies}
								onChange={(e) => {
									setPrintTwoCopies(e.target.checked);
									markDirty();
								}}
							/>
						}
						label="Print customer and shop copies"
					/>
				</SectionCard>

				<SectionCard
					title="After each sale"
					subtitle="Turn off to go straight to the next sale. Thermal receipts still print automatically, and you can reprint or send the invoice from the sale page."
					icon="heroicons-outline:paper-airplane"
				>
					<FormControlLabel
						control={
							<Switch
								checked={showInvoiceAfterSale}
								onChange={(e) => {
									setShowInvoiceAfterSale(e.target.checked);
									markDirty();
								}}
							/>
						}
						label="Show the Send invoice window"
					/>
				</SectionCard>

				<SectionCard
					title="Thermal print agent"
					subtitle="Shopynn Print runs on the checkout PC with the USB printer."
					icon="heroicons-outline:printer"
					action={statusChip}
				>
					<Box
						className="mb-5 rounded-xl p-4"
						sx={{
							bgcolor: (theme) => alpha(theme.palette.info.main, theme.palette.mode === 'dark' ? 0.12 : 0.06),
							border: '1px solid',
							borderColor: (theme) => alpha(theme.palette.info.main, 0.2)
						}}
					>
						<Typography variant="subtitle2" fontWeight={700} className="mb-2">
							Quick setup
						</Typography>
						<Box component="ol" className="m-0 list-decimal space-y-1.5 pl-4 text-sm" sx={{ color: 'text.secondary' }}>
							<li>Download and install Shopynn Print on the PC with the USB thermal printer.</li>
							<li>Enter that PC’s LAN IP below (same Wi‑Fi/LAN as this browser).</li>
							<li>Print the pairing code, enter it here, test connection, then save.</li>
						</Box>

						<Typography variant="subtitle2" fontWeight={700} className="mb-2 mt-4">
							{checkoutOs === 'windows'
								? 'Install on this Windows PC'
								: checkoutOs === 'mac'
									? 'Install on this checkout Mac'
									: 'Install Shopynn Print'}
							{printManifest?.version ? (
								<Typography component="span" variant="caption" color="text.secondary" className="ml-2 font-normal">
									v{printManifest.version}
								</Typography>
							) : null}
						</Typography>
						{(checkoutOs !== 'windows' || showOtherPrintPlatform) && printManifest?.platforms?.macos ? (
							<Box
								className="mb-3 rounded-lg p-3"
								sx={{
									bgcolor: (theme) =>
										alpha(theme.palette.background.paper, theme.palette.mode === 'dark' ? 0.4 : 1),
									border: '1px solid',
									borderColor: 'divider'
								}}
							>
								<Typography variant="body2" fontWeight={600} className="mb-1">
									Recommended: Terminal (avoids macOS “could not verify” block)
								</Typography>
								<Typography variant="caption" color="text.secondary" className="mb-2 block">
									1. Open <strong>Terminal</strong> on this Mac → 2. Paste the command → 3. Press Return →
									finish the installer prompts.
								</Typography>
								<Box
									className="mb-2 overflow-x-auto rounded-md px-2.5 py-2 font-mono text-xs"
									sx={{ bgcolor: (theme) => alpha(theme.palette.common.black, 0.06) }}
								>
									{macTerminalCommand}
								</Box>
								<Box className="flex flex-wrap gap-2">
									<Button
										type="button"
										size="small"
										variant="contained"
										color="secondary"
										onClick={copyMacTerminalCommand}
										startIcon={<FuseSvgIcon size={16}>heroicons-outline:clipboard-document</FuseSvgIcon>}
									>
										{macCmdCopied ? 'Copied' : 'Copy command'}
									</Button>
									<Button
										component="a"
										size="small"
										variant="outlined"
										href={printAgentMacInstallCommandUrl()}
										download="Install Shopynn Print.command"
										startIcon={<FuseSvgIcon size={16}>heroicons-outline:arrow-down-tray</FuseSvgIcon>}
									>
										Download .command helper
									</Button>
								</Box>
							</Box>
						) : null}
						{checkoutOs === 'windows' ? (
							<Box className="mb-3">
								<Button
									component={printManifest?.platforms?.windows ? 'a' : 'button'}
									href={printManifest?.platforms?.windows?.url}
									download={printManifest?.platforms?.windows?.filename}
									target={printManifest?.platforms?.windows ? '_blank' : undefined}
									rel={printManifest?.platforms?.windows ? 'noopener noreferrer' : undefined}
									variant="contained"
									disabled={!printManifest?.platforms?.windows}
									startIcon={<WindowsMark />}
								>
									{printManifest?.platforms?.windows
										? `Download for Windows${formatPrintAgentBytes(printManifest.platforms.windows.size) ? ` · ${formatPrintAgentBytes(printManifest.platforms.windows.size)}` : ''}`
										: 'Windows installer unavailable'}
								</Button>
								<Typography variant="caption" color="text.secondary" className="mt-2 block">
									Also available for{' '}
									<Button
										type="button"
										size="small"
										onClick={() => setShowOtherPrintPlatform((open) => !open)}
										sx={{ textTransform: 'none', minWidth: 0, p: 0, verticalAlign: 'baseline' }}
									>
										Mac
									</Button>
								</Typography>
							</Box>
						) : checkoutOs === 'mac' ? (
							<Box className="mb-3">
								{printManifest?.platforms?.macos ? (
									<Typography variant="caption" color="text.secondary" className="mb-1 block">
										<a
											href={printManifest.platforms.macos.url}
											target="_blank"
											rel="noopener noreferrer"
										>
											macOS .pkg (advanced)
										</a>
									</Typography>
								) : null}
								<Typography variant="caption" color="text.secondary" className="block">
									Also available for{' '}
									{printManifest?.platforms?.windows ? (
										<a href={printManifest.platforms.windows.url} target="_blank" rel="noopener noreferrer">
											Windows
										</a>
									) : (
										'Windows'
									)}
								</Typography>
							</Box>
						) : (
							<Box className="mb-6 flex flex-wrap gap-2">
								{(
									[
										{ id: 'windows' as const, label: 'Windows (.exe)', icon: <WindowsMark /> },
										{ id: 'macos' as const, label: 'macOS .pkg (advanced)', icon: <AppleMark /> }
									] as const
								).map((os) => {
									const platform = printManifest?.platforms?.[os.id];
									const sizeLabel = formatPrintAgentBytes(platform?.size);
									return (
										<Button
											key={os.id}
											component={platform ? 'a' : 'button'}
											href={platform?.url}
											download={platform ? platform.filename : undefined}
											target={platform ? '_blank' : undefined}
											rel={platform ? 'noopener noreferrer' : undefined}
											variant="outlined"
											disabled={!platform}
											startIcon={os.icon}
										>
											{platform
												? `${os.label}${sizeLabel ? ` · ${sizeLabel}` : ''}`
												: `${os.label} · unavailable`}
										</Button>
									);
								})}
							</Box>
						)}
						<Typography variant="caption" color="text.secondary" className="block">
							Run install on the checkout PC (not your phone).
							{checkoutOs !== 'windows'
								? ' Direct .pkg download may be blocked by macOS Gatekeeper — use the Terminal command above instead.'
								: null}{' '}
							{checkoutOs !== 'mac' ? (
								<>
									On Windows, if the USB printer is not detected after install, install WinUSB with{' '}
									<a href={printManifest?.zadig_url || PRINT_AGENT_ZADIG_URL} target="_blank" rel="noopener noreferrer">
										Zadig
									</a>
									.
								</>
							) : null}
							{checkoutOs === 'windows' && !printManifest?.platforms?.windows
								? ' Windows installer will appear here once published.'
								: null}
						</Typography>
					</Box>

					<Box className="grid gap-4 sm:grid-cols-[1fr_140px]">
						<TextField
							fullWidth
							label="Host / IP"
							placeholder="192.168.1.50"
							value={printHost}
							disabled={saving || agentStatus === 'testing'}
							onChange={(e) => {
								setPrintHost(e.target.value);
								setAgentStatus('idle');
								setStatusMessage('');
								markDirty();
							}}
							InputProps={{
								startAdornment: (
									<InputAdornment position="start">
										<FuseSvgIcon size={20}>heroicons-outline:computer-desktop</FuseSvgIcon>
									</InputAdornment>
								)
							}}
						/>
						<TextField
							fullWidth
							label="Port"
							value={printPort}
							disabled={saving || agentStatus === 'testing'}
							onChange={(e) => {
								setPrintPort(e.target.value.replace(/[^0-9]/g, ''));
								setAgentStatus('idle');
								setStatusMessage('');
								markDirty();
							}}
							InputProps={{
								startAdornment: (
									<InputAdornment position="start">
										<FuseSvgIcon size={18}>heroicons-outline:hashtag</FuseSvgIcon>
									</InputAdornment>
								)
							}}
						/>
					</Box>

					<TextField
						fullWidth
						className="mt-4"
						label="Pairing code"
						type="password"
						autoComplete="off"
						value={printKey}
						disabled={saving || agentStatus === 'testing'}
						onChange={(e) => {
							setPrintKey(e.target.value);
							setAgentStatus('idle');
							setStatusMessage('');
							markDirty();
						}}
						helperText="Click “Print pairing code” to print it on the receipt printer, then type it here."
						InputProps={{
							startAdornment: (
								<InputAdornment position="start">
									<FuseSvgIcon size={18}>heroicons-outline:key</FuseSvgIcon>
								</InputAdornment>
							)
						}}
					/>

					<Typography variant="caption" color="text.secondary" className="mt-3 block font-mono">
						Endpoint: {endpointPreview}
					</Typography>

					{statusMessage ? (
						<Alert
							severity={
								agentStatus === 'ok'
									? 'success'
									: agentStatus === 'ok-no-printer'
										? 'warning'
										: agentStatus === 'error'
											? 'error'
											: 'info'
							}
							className="mt-4"
							sx={{ borderRadius: 2 }}
						>
							{statusMessage}
						</Alert>
					) : null}

					<Box className="mt-4 flex flex-wrap gap-2">
						<Button
							type="button"
							variant="outlined"
							onClick={onTestPrintAgent}
							disabled={agentStatus === 'testing' || saving}
							startIcon={
								<FuseSvgIcon size={18}>
									{agentStatus === 'testing'
										? 'heroicons-outline:arrow-path'
										: 'heroicons-outline:signal'}
								</FuseSvgIcon>
							}
						>
							{agentStatus === 'testing' ? 'Testing…' : 'Test connection'}
						</Button>
						<Button
							type="button"
							variant="outlined"
							onClick={onPrintPairingCode}
							disabled={pairing || agentStatus === 'testing' || saving}
							startIcon={<FuseSvgIcon size={18}>heroicons-outline:printer</FuseSvgIcon>}
						>
							{pairing ? 'Printing…' : 'Print pairing code'}
						</Button>
					</Box>
				</SectionCard>

				<Divider />

				<Box className="flex flex-wrap items-center justify-between gap-3">
					<Typography variant="body2" color="text.secondary">
						{dirty ? 'You have unsaved changes.' : 'All changes are saved.'}
					</Typography>
					<Button
						type="submit"
						variant="contained"
						color="secondary"
						disabled={saving || !dirty}
						startIcon={
							<FuseSvgIcon size={18}>
								{saving ? 'heroicons-outline:arrow-path' : 'heroicons-outline:check'}
							</FuseSvgIcon>
						}
					>
						{saving ? 'Saving…' : 'Save settings'}
					</Button>
				</Box>
			</Box>
		</PermissionGate>
	);
}
