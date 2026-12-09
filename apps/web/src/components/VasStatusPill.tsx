const STATUS_PILL: Record<string, { label: string; color: string; soft: string }> = {
	SUCCESS: { label: 'Success', color: '#047857', soft: '#D1FAE5' },
	APPROVED: { label: 'Approved', color: '#047857', soft: '#D1FAE5' },
	PAID: { label: 'Paid', color: '#047857', soft: '#D1FAE5' },
	PENDING: { label: 'Pending', color: '#B45309', soft: '#FEF3C7' },
	FAILED: { label: 'Failed', color: '#B91C1C', soft: '#FEE2E2' },
	REJECTED: { label: 'Rejected', color: '#B91C1C', soft: '#FEE2E2' },
	REFUNDED: { label: 'Refunded', color: '#1D4ED8', soft: '#DBEAFE' }
};

function titleCaseStatus(key: string) {
	return key
		.split(/[_-]+/)
		.map((p) => p.charAt(0) + p.slice(1).toLowerCase())
		.join(' ');
}

/** Compact status label for Quick Vend / float / transaction lists. */
export default function VasStatusPill({ status }: { status?: string | null }) {
	const key = String(status || '')
		.trim()
		.toUpperCase();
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
