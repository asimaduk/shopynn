'use client';

import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import FuseLoading from '@fuse/core/FuseLoading';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import {
	useDisableMyMfaMutation,
	useEnableMyMfaMutation,
	useGetMyMfaQuery,
	useStartMyMfaSetupMutation
} from '../ProfileApi';

const groupedSecret = (secret: string) => secret.replace(/(.{4})/g, '$1 ').trim();

export default function MfaPage() {
	const { data, isLoading, refetch } = useGetMyMfaQuery();
	const [startSetup, { isLoading: starting }] = useStartMyMfaSetupMutation();
	const [enableMfa, { isLoading: enabling }] = useEnableMyMfaMutation();
	const [disableMfa, { isLoading: disabling }] = useDisableMyMfaMutation();

	const [setup, setSetup] = useState<{ secret: string; otpauth_url: string; qr_data_url: string } | null>(null);
	const [showManualKey, setShowManualKey] = useState(false);
	const [code, setCode] = useState('');
	const [password, setPassword] = useState('');
	const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
	const [error, setError] = useState<string | null>(null);

	const messageFrom = (err: unknown) => {
		const e = err as { data?: { message?: string } };
		return e?.data?.message || 'Could not update two-factor sign-in.';
	};

	if (isLoading) return <FuseLoading />;

	return (
		<div className="w-full px-4 py-6">
			<Paper className="mx-auto max-w-2xl p-6 rounded-xl shadow-sm">
				<div className="mb-4 flex items-center gap-2">
					<FuseSvgIcon>heroicons-outline:shield-check</FuseSvgIcon>
					<Typography variant="h6" className="font-semibold">
						Two-factor sign-in
					</Typography>
				</div>
				<Typography color="text.secondary" className="mb-4">
					Optional for shop team accounts. When it is on, sign-in asks for a code from an authenticator app after the
					password.
				</Typography>

				{error ? (
					<Alert severity="error" className="mb-4">
						{error}
					</Alert>
				) : null}

				{recoveryCodes ? (
					<Box className="mb-4">
						<Alert severity="warning" className="mb-3">
							Save these recovery codes now. Each one works once if you lose your authenticator. They will not be
							shown again.
						</Alert>
						<Box className="grid grid-cols-2 gap-2 font-mono">
							{recoveryCodes.map((item) => (
								<div key={item}>{item}</div>
							))}
						</Box>
						<Button
							className="mt-4"
							variant="contained"
							onClick={() => {
								setRecoveryCodes(null);
								void refetch();
							}}
						>
							I saved these codes
						</Button>
					</Box>
				) : null}

				{!recoveryCodes && data && !data.available && !data.enabled ? (
					<Alert severity="info">Two-factor sign-in is for shop team accounts that sign in with email and password.</Alert>
				) : null}

				{!recoveryCodes && data?.available && !data.enabled && !setup ? (
					<Button
						variant="contained"
						disabled={starting}
						onClick={async () => {
							setError(null);
							try {
								const started = await startSetup().unwrap();
								setSetup({
									secret: started.secret,
									otpauth_url: started.otpauth_url,
									qr_data_url: started.qr_data_url
								});
								setShowManualKey(false);
								setCode('');
							} catch (err) {
								setError(messageFrom(err));
							}
						}}
					>
						{starting ? 'Starting…' : 'Turn on two-factor sign-in'}
					</Button>
				) : null}

				{!recoveryCodes && setup ? (
					<Box className="flex flex-col gap-3">
						<Typography>
							Scan this QR code with Google Authenticator, Microsoft Authenticator, or a similar app. Then enter the
							6-digit code the app shows.
						</Typography>
						{setup.qr_data_url ? (
							<Box
								component="img"
								src={setup.qr_data_url}
								alt="Authenticator setup QR code"
								sx={{ width: 220, height: 220, alignSelf: 'flex-start', bgcolor: '#fff', p: 1, borderRadius: 1 }}
							/>
						) : null}
						<Button
							variant="text"
							sx={{ alignSelf: 'flex-start' }}
							onClick={() => setShowManualKey((open) => !open)}
						>
							{showManualKey ? 'Hide setup key' : "Can't scan? Enter the setup key"}
						</Button>
						{showManualKey ? (
							<>
								<Typography className="font-mono text-lg tracking-wide">{groupedSecret(setup.secret)}</Typography>
								<Typography variant="body2" color="text.secondary">
									In the authenticator app, choose “Enter a setup key” and use this key. Account name: Shopynn.
								</Typography>
							</>
						) : null}
						<TextField
							label="6-digit code"
							value={code}
							onChange={(e) => setCode(e.target.value)}
							autoComplete="one-time-code"
						/>
						<div className="flex gap-2">
							<Button
								variant="contained"
								disabled={enabling || code.trim().length < 6}
								onClick={async () => {
									setError(null);
									try {
										const result = await enableMfa({ code: code.trim() }).unwrap();
										setSetup(null);
										setCode('');
										setRecoveryCodes(result.recovery_codes || []);
									} catch (err) {
										setError(messageFrom(err));
									}
								}}
							>
								{enabling ? 'Confirming…' : 'Confirm and turn on'}
							</Button>
							<Button
								disabled={enabling}
								onClick={() => {
									setSetup(null);
									setCode('');
								}}
							>
								Cancel
							</Button>
						</div>
					</Box>
				) : null}

				{!recoveryCodes && data?.enabled ? (
					<Box className="flex flex-col gap-3">
						<Alert severity="success">
							Two-factor sign-in is on.
							{typeof data.recovery_codes_remaining === 'number'
								? ` ${data.recovery_codes_remaining} recovery codes left.`
								: ''}
						</Alert>
						<TextField
							label="Current password"
							type="password"
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							autoComplete="current-password"
						/>
						<TextField
							label="Authenticator or recovery code"
							value={code}
							onChange={(e) => setCode(e.target.value)}
							autoComplete="one-time-code"
						/>
						<Button
							color="error"
							variant="outlined"
							disabled={disabling || !password || !code.trim()}
							onClick={async () => {
								setError(null);
								try {
									await disableMfa({ password, code: code.trim() }).unwrap();
									setPassword('');
									setCode('');
								} catch (err) {
									setError(messageFrom(err));
								}
							}}
						>
							{disabling ? 'Turning off…' : 'Turn off two-factor sign-in'}
						</Button>
					</Box>
				) : null}

				<div className="mt-6">
					<Button component={Link} to="/apps/profile" variant="text">
						Back to profile
					</Button>
				</div>
			</Paper>
		</div>
	);
}
