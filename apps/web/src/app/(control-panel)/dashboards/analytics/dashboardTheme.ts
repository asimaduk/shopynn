/** Soft retail dashboard accents — coral / teal / blue / amber (avoid purple). */
export const dashColors = {
	coral: '#F07167',
	coralSoft: 'rgba(240, 113, 103, 0.12)',
	blue: '#4C8BF5',
	blueSoft: 'rgba(76, 139, 245, 0.12)',
	teal: '#2EC4B6',
	tealSoft: 'rgba(46, 196, 182, 0.12)',
	amber: '#F4A261',
	amberSoft: 'rgba(244, 162, 97, 0.14)',
	slate: '#64748B',
	grid: 'rgba(148, 163, 184, 0.25)',
	tooltip: '#0F172A'
} as const;

export type DashAccent = 'coral' | 'blue' | 'teal' | 'amber';

export const dashAccentMap: Record<
	DashAccent,
	{ main: string; soft: string }
> = {
	coral: { main: dashColors.coral, soft: dashColors.coralSoft },
	blue: { main: dashColors.blue, soft: dashColors.blueSoft },
	teal: { main: dashColors.teal, soft: dashColors.tealSoft },
	amber: { main: dashColors.amber, soft: dashColors.amberSoft }
};
