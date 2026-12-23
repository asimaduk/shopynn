const STATUS_PILL: Record<string, { label: string; color: string; soft: string }> = {
	success: { label: 'Paid', color: '#047857', soft: '#D1FAE5' },
	paid: { label: 'Paid', color: '#047857', soft: '#D1FAE5' },
	completed: { label: 'Paid', color: '#047857', soft: '#D1FAE5' },
	pending: { label: 'Pending', color: '#B45309', soft: '#FEF3C7' },
	otp: { label: 'Pending', color: '#B45309', soft: '#FEF3C7' },
	ongoing: { label: 'Pending', color: '#B45309', soft: '#FEF3C7' },
	send_otp: { label: 'Pending', color: '#B45309', soft: '#FEF3C7' },
	failed: { label: 'Failed', color: '#B91C1C', soft: '#FEE2E2' },
	error: { label: 'Failed', color: '#B91C1C', soft: '#FEE2E2' },
	abandoned: { label: 'Abandoned', color: '#475569', soft: '#F1F5F9' },
	voided: { label: 'Voided', color: '#B91C1C', soft: '#FEE2E2' },
	reversed: { label: 'Reversed', color: '#1D4ED8', soft: '#DBEAFE' }
};

function titleCaseStatus(value: string) {
	return value
		.split(/[_-]+/)
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
		.join(' ');
}

export function paymentStatusLabel(status?: string | null) {
	const key = String(status || '')
		.trim()
		.toLowerCase();
	return STATUS_PILL[key]?.label || (key ? titleCaseStatus(key) : 'Unknown');
}

export default function PaymentStatusPill({ status }: { status?: string | null }) {
	const key = String(status || '')
		.trim()
		.toLowerCase();
	const tone = STATUS_PILL[key] || {
		label: key ? titleCaseStatus(key) : 'Unknown',
		color: '#475569',
		soft: '#F1F5F9'
	};

	return (
		<span
			className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide"
			style={{ backgroundColor: tone.soft, color: tone.color }}
		>
			<span
				className="h-1.5 w-1.5 shrink-0 rounded-sm"
				style={{ backgroundColor: tone.color }}
				aria-hidden
			/>
			{tone.label}
		</span>
	);
}
