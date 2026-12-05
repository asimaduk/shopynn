'use client';

import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Typography from '@mui/material/Typography';

type StockNoticeDialogProps = {
	open: boolean;
	title?: string;
	message: string;
	onClose: () => void;
};

/** Sticky POS notice — stays until the cashier dismisses it (unlike toasts). */
export default function StockNoticeDialog({
	open,
	title = 'Not enough stock',
	message,
	onClose
}: StockNoticeDialogProps) {
	const lines = String(message || '')
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);

	return (
		<Dialog
			open={open}
			onClose={onClose}
			aria-labelledby="stock-notice-title"
			maxWidth="sm"
			fullWidth
			scroll="paper"
		>
			<DialogTitle id="stock-notice-title">{title}</DialogTitle>
			<DialogContent
				dividers
				sx={{
					// Keep title + actions on-screen; only the item list scrolls.
					maxHeight: 'min(60vh, calc(100dvh - 200px))',
					overflowY: 'auto',
					WebkitOverflowScrolling: 'touch'
				}}
			>
				{lines.map((line, idx) => (
					<Typography
						key={`${idx}-${line.slice(0, 24)}`}
						variant="body1"
						color="text.secondary"
						className={idx === 0 ? undefined : 'mt-1'}
						sx={{ whiteSpace: 'pre-wrap' }}
					>
						{line}
					</Typography>
				))}
			</DialogContent>
			<DialogActions>
				<Button
					onClick={onClose}
					variant="contained"
					color="primary"
					autoFocus
				>
					OK
				</Button>
			</DialogActions>
		</Dialog>
	);
}
