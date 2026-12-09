'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSession } from 'next-auth/react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import CircularProgress from '@mui/material/CircularProgress';
import apiFetch from '@/utils/apiFetch';
import { StepUpRequest, subscribeStepUp } from '@/utils/stepUp';

async function postStepUp(path: string, body: Record<string, unknown>) {
	const session = await getSession();
	const res = await apiFetch(`/api/users/me/step-up/${path}`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${session?.accessToken}` },
		body: JSON.stringify(body)
	});
	const json = await res.json().catch(() => ({}));
	if (!res.ok) {
		const msg =
			json?.message ||
			json?.error ||
			json?.data?.message ||
			(typeof json?.error === 'string' ? json.error : null) ||
			'Something went wrong. Try again.';
		throw new Error(String(msg));
	}
	// Prefer nested data; fall back if a proxy flattened the payload.
	return (json?.data && typeof json.data === 'object' ? json.data : json) || {};
}

/** Code prompt shown before withdrawals, payout changes, and VAS commission moves. */
export default function StepUpHost() {
	const [request, setRequest] = useState<StepUpRequest | null>(null);
	const [destination, setDestination] = useState('');
	const [channel, setChannel] = useState<'sms' | 'email' | ''>('');
	const [code, setCode] = useState('');
	const [sending, setSending] = useState(false);
	const [verifying, setVerifying] = useState(false);
	const [error, setError] = useState('');
	const [sent, setSent] = useState(false);

	useEffect(() => subscribeStepUp(setRequest), []);

	const sendCode = useCallback(async () => {
		setSending(true);
		setError('');
		try {
			const data = await postStepUp('send-otp', {});
			const ch = String(data.channel || '').toLowerCase();
			setChannel(ch === 'sms' || ch === 'email' ? ch : '');
			setDestination(String(data.destination || '').trim());
			setSent(true);
		} catch (e) {
			setError((e as Error).message);
			setChannel('');
			setDestination('');
			setSent(false);
		} finally {
			setSending(false);
		}
	}, []);

	useEffect(() => {
		if (!request) return;
		setCode('');
		setDestination('');
		setChannel('');
		setError('');
		setSent(false);
		void sendCode();
	}, [request?.id]); // eslint-disable-line react-hooks/exhaustive-deps

	const confirm = async () => {
		if (!request || !/^\d{6}$/.test(code) || verifying) return;
		setVerifying(true);
		setError('');
		try {
			const data = await postStepUp('verify', { otp: code });
			request.finish(data);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setVerifying(false);
		}
	};

	const statusCopy = (() => {
		if (sending && !sent) {
			return 'Sending a 6-digit code to your phone or email…';
		}
		if (destination) {
			if (channel === 'sms') {
				return (
					<>
						We sent a 6-digit code by <strong>SMS</strong> to <strong>{destination}</strong>. Check your
						phone messages.
					</>
				);
			}
			if (channel === 'email') {
				return (
					<>
						We sent a 6-digit code by <strong>email</strong> to <strong>{destination}</strong>. Check your
						inbox (and spam).
					</>
				);
			}
			return (
				<>
					We sent a 6-digit code to <strong>{destination}</strong>.
				</>
			);
		}
		if (error) {
			return 'We couldn’t send a confirmation code yet.';
		}
		return 'Codes go to your profile phone by SMS when available, otherwise to your email.';
	})();

	return (
		<Dialog
			open={Boolean(request)}
			onClose={() => request?.finish(null)}
			maxWidth="xs"
			fullWidth
		>
			<DialogTitle>Confirm it&apos;s you</DialogTitle>
			<DialogContent>
				<Typography variant="body2" color="text.secondary">
					{statusCopy}
				</Typography>
				{destination ? (
					<Alert severity="info" className="mt-3" sx={{ borderRadius: 2 }}>
						{channel === 'sms' ? 'SMS' : channel === 'email' ? 'Email' : 'Code'} destination:{' '}
						<strong>{destination}</strong>
					</Alert>
				) : null}
				{!destination && !sending ? (
					<Typography variant="caption" color="text.secondary" className="mt-2 block">
						Codes go to your profile phone by SMS when available, otherwise to your email.
					</Typography>
				) : null}
				<TextField
					autoFocus
					fullWidth
					value={code}
					onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
					onKeyDown={(e) => {
						if (e.key === 'Enter') void confirm();
					}}
					placeholder="000000"
					disabled={!sent}
					error={Boolean(error)}
					helperText={error || (sent ? ' ' : 'Enter the code after it arrives')}
					slotProps={{
						htmlInput: {
							inputMode: 'numeric',
							autoComplete: 'one-time-code',
							maxLength: 6,
							style: { textAlign: 'center', fontSize: 24, letterSpacing: 8 }
						}
					}}
					className="mt-4"
				/>
				<Button size="small" disabled={sending} onClick={() => void sendCode()}>
					{sending ? <CircularProgress size={16} /> : sent ? 'Send a new code' : 'Try again'}
				</Button>
			</DialogContent>
			<DialogActions className="px-6 pb-4">
				<Button onClick={() => request?.finish(null)} className="rounded-full">
					Cancel
				</Button>
				<Button
					variant="contained"
					className="rounded-full"
					disabled={!sent || code.length !== 6 || verifying}
					onClick={() => void confirm()}
				>
					{verifying ? <CircularProgress size={18} /> : 'Confirm'}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
