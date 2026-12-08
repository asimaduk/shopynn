import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import useTheme from '../hooks/useTheme';

function polar(cx, cy, r, angleDeg) {
	const rad = ((angleDeg - 90) * Math.PI) / 180;
	return {
		x: cx + r * Math.cos(rad),
		y: cy + r * Math.sin(rad),
	};
}

function arcPath(cx, cy, r, startAngle, endAngle) {
	const start = polar(cx, cy, r, startAngle);
	const end = polar(cx, cy, r, endAngle);
	const sweep = endAngle - startAngle;
	const largeArc = sweep > 180 ? 1 : 0;
	return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

function prepareSlices(slices, gapDeg) {
	const total = slices.reduce((sum, s) => sum + Math.max(0, Number(s.value) || 0), 0);
	if (total <= 0) return [];

	const usable = Math.max(0, 360 - gapDeg * slices.length);
	let cursor = -90;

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
			const side = normalized > 0 && normalized < 180 ? 'right' : 'left';
			return { ...slice, value, pct, startAngle, endAngle, midAngle, side };
		})
		.filter((s) => s.value > 0 && s.endAngle - s.startAngle > 0.5);
}

/**
 * Rounded-cap donut with callout labels — matches web stock analytics ring.
 */
export default function AnalyticsRingChart({
	slices = [],
	centerValue = '0%',
	centerLabel = '',
	size = 300,
}) {
	const { colors, isDark } = useTheme();
	const prepared = useMemo(() => prepareSlices(slices, 21), [slices]);

	const vb = 360;
	const cx = vb / 2;
	const cy = vb / 2;
	const radius = 96;
	const stroke = 26;
	const calloutR = radius + stroke / 2 + 10;
	const elbowR = calloutR + 22;
	const trackColor = isDark ? 'rgba(148,163,184,0.28)' : 'rgba(148,163,184,0.35)';
	const empty = prepared.length === 0;

	return (
		<View style={[styles.wrap, { width: size, height: size }]}>
			<Svg width={size} height={size} viewBox={`0 0 ${vb} ${vb}`}>
				<Circle
					cx={cx}
					cy={cy}
					r={radius}
					fill="none"
					stroke={trackColor}
					strokeWidth={1.25}
					opacity={0.9}
				/>

				{empty ? (
					<Circle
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
						<Path
							key={slice.label}
							d={arcPath(cx, cy, radius, slice.startAngle, slice.endAngle)}
							fill="none"
							stroke={slice.color}
							strokeWidth={stroke}
							strokeLinecap="round"
						/>
					))
				)}

				{prepared.map((slice) => {
					const start = polar(cx, cy, calloutR, slice.midAngle);
					const elbow = polar(cx, cy, elbowR, slice.midAngle);
					const labelX = slice.side === 'right' ? elbow.x + 18 : elbow.x - 18;
					const textAnchor = slice.side === 'right' ? 'start' : 'end';
					const lineEndX = slice.side === 'right' ? labelX - 4 : labelX + 4;

					return (
						<React.Fragment key={`callout-${slice.label}`}>
							<Path
								d={`M ${start.x} ${start.y} L ${elbow.x} ${elbow.y} L ${lineEndX} ${elbow.y}`}
								fill="none"
								stroke={slice.color}
								strokeWidth={1.5}
								strokeLinecap="round"
								strokeLinejoin="round"
								opacity={0.85}
							/>
							<SvgText
								x={labelX}
								y={elbow.y - 4}
								textAnchor={textAnchor}
								fill={slice.color}
								fontSize="15"
								fontWeight="800"
								fontFamily="FiraSans-Bold"
							>
								{`${slice.pct}%`}
							</SvgText>
							<SvgText
								x={labelX}
								y={elbow.y + 14}
								textAnchor={textAnchor}
								fill={slice.color}
								fontSize="12"
								fontWeight="600"
								fontFamily="FiraSans-SemiBold"
								opacity={0.92}
							>
								{slice.label}
							</SvgText>
						</React.Fragment>
					);
				})}

				<SvgText
					x={cx}
					y={cy - 2}
					textAnchor="middle"
					fill={colors.text}
					fontSize="34"
					fontWeight="800"
					fontFamily="FiraSans-Bold"
				>
					{centerValue}
				</SvgText>
				<SvgText
					x={cx}
					y={cy + 22}
					textAnchor="middle"
					fill={colors.textTertiary}
					fontSize="13"
					fontWeight="600"
					fontFamily="FiraSans-SemiBold"
				>
					{centerLabel}
				</SvgText>
			</Svg>

			{empty ? (
				<Text style={[styles.emptyHint, { color: colors.textTertiary }]}>No stock status data yet</Text>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	wrap: {
		alignSelf: 'center',
		alignItems: 'center',
		justifyContent: 'center',
	},
	emptyHint: {
		position: 'absolute',
		bottom: 8,
		fontSize: 11,
		fontFamily: 'FiraSans-Regular',
	},
});
