'use client';

import * as React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';

export type RingSlice = {
	label: string;
	value: number;
	color: string;
};

type CalloutSide = 'left' | 'right';

type PreparedSlice = RingSlice & {
	pct: number;
	startAngle: number;
	endAngle: number;
	midAngle: number;
	side: CalloutSide;
};

function polar(cx: number, cy: number, r: number, angleDeg: number) {
	const rad = ((angleDeg - 90) * Math.PI) / 180;
	return {
		x: cx + r * Math.cos(rad),
		y: cy + r * Math.sin(rad)
	};
}

function arcPath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
	const start = polar(cx, cy, r, startAngle);
	const end = polar(cx, cy, r, endAngle);
	const sweep = endAngle - startAngle;
	const largeArc = sweep > 180 ? 1 : 0;
	// sweep-flag 1 = clockwise (matches increasing angle from top)
	return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

function prepareSlices(slices: RingSlice[], gapDeg: number): PreparedSlice[] {
	const total = slices.reduce((sum, s) => sum + Math.max(0, Number(s.value) || 0), 0);
	if (total <= 0) {
		return [];
	}

	const usable = Math.max(0, 360 - gapDeg * slices.length);
	let cursor = -90; // start at top, clock-wise via increasing angles

	return slices
		.map((slice) => {
			const value = Math.max(0, Number(slice.value) || 0);
			const pct = Math.round((value / total) * 100);
			const sweep = (value / total) * usable;
			const startAngle = cursor + gapDeg / 2;
			const endAngle = startAngle + sweep;
			const midAngle = (startAngle + endAngle) / 2;
			cursor = endAngle + gapDeg / 2;
			const normalized = ((midAngle % 360) + 360) % 360;
			const side: CalloutSide = normalized > 0 && normalized < 180 ? 'right' : 'left';
			return {
				...slice,
				value,
				pct,
				startAngle,
				endAngle,
				midAngle,
				side
			};
		})
		.filter((s) => s.value > 0 && s.endAngle - s.startAngle > 0.5);
}

/**
 * Rounded-cap donut with callout labels — matches sale-analytics style rings.
 */
export default function AnalyticsRingChart({
	slices,
	centerValue,
	centerLabel,
	size = 300
}: {
	slices: RingSlice[];
	centerValue: string;
	centerLabel: string;
	size?: number;
}) {
	const theme = useTheme();
	const prepared = React.useMemo(() => prepareSlices(slices, 21), [slices]);

	const vb = 360;
	const cx = vb / 2;
	const cy = vb / 2;
	const radius = 96;
	const stroke = 26;
	const trackR = radius;
	const calloutR = radius + stroke / 2 + 10;
	const elbowR = calloutR + 22;
	const isDark = theme.palette.mode === 'dark';
	const trackColor = isDark ? 'rgba(148,163,184,0.28)' : 'rgba(148,163,184,0.35)';
	const labelMuted = theme.palette.text.secondary;
	const valueColor = theme.palette.text.primary;

	const empty = prepared.length === 0;

	return (
		<Box
			sx={{
				position: 'relative',
				width: '100%',
				maxWidth: size,
				mx: 'auto',
				aspectRatio: '1 / 1'
			}}
		>
			<svg viewBox={`0 0 ${vb} ${vb}`} width="100%" height="100%" role="img" aria-label={centerLabel}>
				{/* Soft track through the ring */}
				<circle
					cx={cx}
					cy={cy}
					r={trackR}
					fill="none"
					stroke={trackColor}
					strokeWidth={1.25}
					opacity={0.9}
				/>

				{empty ? (
					<circle
						cx={cx}
						cy={cy}
						r={radius}
						fill="none"
						stroke={trackColor}
						strokeWidth={stroke}
						strokeLinecap="round"
						opacity={0.55}
					/>
				) : (
					prepared.map((slice) => (
						<path
							key={slice.label}
							d={arcPath(cx, cy, radius, slice.startAngle, slice.endAngle)}
							fill="none"
							stroke={slice.color}
							strokeWidth={stroke}
							strokeLinecap="round"
						/>
					))
				)}

				{/* Callout leaders + labels */}
				{prepared.map((slice) => {
					const start = polar(cx, cy, calloutR, slice.midAngle);
					const elbow = polar(cx, cy, elbowR, slice.midAngle);
					const labelX = slice.side === 'right' ? elbow.x + 18 : elbow.x - 18;
					const textAnchor = slice.side === 'right' ? 'start' : 'end';
					const lineEndX = slice.side === 'right' ? labelX - 4 : labelX + 4;

					return (
						<g key={`callout-${slice.label}`}>
							<path
								d={`M ${start.x} ${start.y} L ${elbow.x} ${elbow.y} L ${lineEndX} ${elbow.y}`}
								fill="none"
								stroke={slice.color}
								strokeWidth={1.5}
								strokeLinecap="round"
								strokeLinejoin="round"
								opacity={0.85}
							/>
							<text
								x={labelX}
								y={elbow.y - 6}
								textAnchor={textAnchor}
								fill={slice.color}
								style={{ fontSize: 15, fontWeight: 800, fontFamily: 'inherit' }}
							>
								{slice.pct}%
							</text>
							<text
								x={labelX}
								y={elbow.y + 12}
								textAnchor={textAnchor}
								fill={slice.color}
								style={{ fontSize: 12, fontWeight: 600, fontFamily: 'inherit', opacity: 0.92 }}
							>
								{slice.label}
							</text>
						</g>
					);
				})}

				{/* Center copy */}
				<text
					x={cx}
					y={cy - 4}
					textAnchor="middle"
					fill={valueColor}
					style={{ fontSize: 34, fontWeight: 800, fontFamily: 'inherit', letterSpacing: '-0.04em' }}
				>
					{centerValue}
				</text>
				<text
					x={cx}
					y={cy + 20}
					textAnchor="middle"
					fill={labelMuted}
					style={{ fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}
				>
					{centerLabel}
				</text>
			</svg>

			{empty ? (
				<Typography
					variant="caption"
					color="text.secondary"
					sx={{ position: 'absolute', left: 0, right: 0, bottom: 8, textAlign: 'center' }}
				>
					No stock status data yet
				</Typography>
			) : null}
		</Box>
	);
}
