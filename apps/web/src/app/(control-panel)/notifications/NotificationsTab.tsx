'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import GlobalStyles from '@mui/material/GlobalStyles';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import LinearProgress from '@mui/material/LinearProgress';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Switch from '@mui/material/Switch';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import FuseLoading from '@fuse/core/FuseLoading';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import { useSnackbar } from 'notistack';
import {
	useGetMePreferencesQuery,
	useUpdateMePreferencesMutation
} from '../apps/profile/ProfileApi';
import NotificationsHeader from './NotificationsHeader';

/** Mirrors mobile notification preferences — `/api/users/me/preferences`. */
type NotifTypesState = {
	lowStock: boolean;
	newSale: boolean;
	onlineOrders: boolean;
	dailySummary: boolean;
	marketing: boolean;
};

const DEFAULT_SETTINGS: NotifTypesState = {
	lowStock: true,
	newSale: true,
	onlineOrders: true,
	dailySummary: false,
	marketing: false
};

type MePreferencesShape = {
	notifications?: Record<string, unknown>;
	locale?: unknown;
	timezone?: unknown;
};

type NotifTab = 'inventory' | 'operations';

const SETTING_DEFS: {
	key: keyof NotifTypesState;
	tab: NotifTab;
	label: string;
	description: string;
	icon: string;
}[] = [
	{
		key: 'lowStock',
		tab: 'inventory',
		label: 'Low stock alerts',
		description: 'When products fall below minimum levels.',
		icon: 'heroicons-outline:cube'
	},
	{
		key: 'newSale',
		tab: 'inventory',
		label: 'New sales',
		description: 'Every new transaction.',
		icon: 'heroicons-outline:shopping-cart'
	},
	{
		key: 'onlineOrders',
		tab: 'operations',
		label: 'Online orders',
		description: 'New store orders and status changes for customers you serve.',
		icon: 'heroicons-outline:archive-box'
	},
	{
		key: 'dailySummary',
		tab: 'operations',
		label: 'Daily summary',
		description: 'End-of-day performance snapshot.',
		icon: 'heroicons-outline:chart-bar'
	}
];

function preferencesToSettings(prefs: Record<string, unknown> | null | undefined): NotifTypesState {
	const types = (prefs as MePreferencesShape | null | undefined)?.notifications?.types as
		| string[]
		| Record<string, boolean | undefined>
		| undefined;

	if (!types) return { ...DEFAULT_SETTINGS };

	if (Array.isArray(types)) {
		return Object.fromEntries(
			Object.keys(DEFAULT_SETTINGS).map((k) => {
				if (k === 'onlineOrders') {
					return [k, types.includes('onlineOrders') || types.includes('approvals')];
				}
				return [k, types.includes(k)];
			})
		) as NotifTypesState;
	}

	const t = types;
	return {
		lowStock: t.lowStock !== false,
		newSale: t.newSale !== false,
		onlineOrders:
			t.onlineOrders === false ? false : t.onlineOrders === true ? true : t.approvals !== false,
		dailySummary: t.dailySummary === true,
		marketing: t.marketing === true
	};
}

function settingsToPreferences(
	settings: NotifTypesState,
	existingPrefs: Record<string, unknown> | null | undefined
) {
	const existing = existingPrefs as MePreferencesShape | null | undefined;
	const notif = (existing?.notifications as Record<string, unknown> | undefined) || {};
	const body: Record<string, unknown> = {
		notifications: {
			...notif,
			types: { ...DEFAULT_SETTINGS, ...settings }
		}
	};

	if (existing?.locale != null) body.locale = existing.locale;
	if (existing?.timezone != null) body.timezone = existing.timezone;

	return body;
}

function SettingRow(props: {
	label: string;
	description: string;
	icon: string;
	checked: boolean;
	disabled?: boolean;
	onChange: () => void;
	isLast?: boolean;
}) {
	const theme = useTheme();
	const accent = theme.palette.primary.main;
	const { label, description, icon, checked, disabled, onChange, isLast } = props;

	return (
		<>
			<ListItem
				alignItems="flex-start"
				secondaryAction={
					<Switch
						edge="end"
						size="small"
						checked={checked}
						disabled={disabled}
						onChange={onChange}
						color="primary"
						inputProps={{ 'aria-label': label }}
					/>
				}
				sx={{
					py: 2,
					px: 2.5,
					pr: 7,
					'&:hover': {
						bgcolor: alpha(
							theme.palette.primary.main,
							theme.palette.mode === 'dark' ? 0.06 : 0.03
						)
					}
				}}
			>
				<ListItemIcon sx={{ minWidth: 52, mt: 0.25 }}>
					<Avatar
						variant="rounded"
						sx={{
							width: 40,
							height: 40,
							bgcolor: alpha(accent, theme.palette.mode === 'dark' ? 0.22 : 0.12),
							color: accent
						}}
					>
						<FuseSvgIcon size={20}>{icon}</FuseSvgIcon>
					</Avatar>
				</ListItemIcon>
				<ListItemText
					primary={
						<Typography variant="subtitle2" component="span" sx={{ fontWeight: 600, lineHeight: 1.35 }}>
							{label}
						</Typography>
					}
					secondary={
						<Typography
							variant="body2"
							color="text.secondary"
							component="span"
							sx={{ mt: 0.5, display: 'block', lineHeight: 1.5 }}
						>
							{description}
						</Typography>
					}
					sx={{ my: 0 }}
				/>
			</ListItem>
			{!isLast ? <Divider component="li" sx={{ ml: 'calc(52px + 20px)' }} /> : null}
		</>
	);
}

export default function NotificationsTab() {
	const { enqueueSnackbar } = useSnackbar();
	const {
		data: preferences,
		isLoading,
		isError,
		refetch
	} = useGetMePreferencesQuery();
	const [updateMePreferences, { isLoading: saving }] = useUpdateMePreferencesMutation();

	const [settings, setSettings] = useState<NotifTypesState>(DEFAULT_SETTINGS);
	const [tab, setTab] = useState<NotifTab>('inventory');

	useEffect(() => {
		if (preferences != null) {
			setSettings(preferencesToSettings(preferences as Record<string, unknown>));
		}
	}, [preferences]);

	const enabledCount = useMemo(
		() => SETTING_DEFS.filter((d) => settings[d.key]).length,
		[settings]
	);

	const tabRows = useMemo(
		() => SETTING_DEFS.filter((d) => d.tab === tab),
		[tab]
	);

	const inventoryOn = SETTING_DEFS.filter((d) => d.tab === 'inventory' && settings[d.key]).length;
	const operationsOn = SETTING_DEFS.filter((d) => d.tab === 'operations' && settings[d.key]).length;

	const toggle = useCallback(
		async (key: keyof NotifTypesState) => {
			const prev = settings;
			const next = { ...settings, [key]: !settings[key] };
			setSettings(next);
			try {
				const body = settingsToPreferences(
					next,
					preferences as Record<string, unknown> | null | undefined
				);
				await updateMePreferences(body).unwrap();
				await refetch();
			} catch (e: unknown) {
				setSettings(prev);
				const msg =
					(e as { data?: { message?: string } })?.data?.message ||
					(e as Error)?.message ||
					'Failed to save preferences';
				enqueueSnackbar(msg, { variant: 'error' });
			}
		},
		[settings, preferences, updateMePreferences, refetch, enqueueSnackbar]
	);

	if (isLoading) {
		return (
			<Box className="flex min-h-[320px] items-center justify-center p-8">
				<FuseLoading />
			</Box>
		);
	}

	if (isError) {
		return (
			<div className="w-full h-full flex flex-col px-4">
				<NotificationsHeader enabledCount={0} totalCount={SETTING_DEFS.length} />
				<Alert severity="error" variant="outlined" sx={{ borderRadius: 2, maxWidth: 560 }}>
					Could not load notification preferences. Please try again later.
				</Alert>
			</div>
		);
	}

	return (
		<>
			<GlobalStyles
				styles={() => ({
					'#root': {
						maxHeight: '100vh'
					}
				})}
			/>
			<div className="w-full h-full flex flex-col px-4">
				<NotificationsHeader
					enabledCount={enabledCount}
					totalCount={SETTING_DEFS.length}
					saving={saving}
				/>

				<Typography color="text.secondary" className="mb-3 max-w-2xl text-sm">
					Choose which alerts you want. Each toggle saves immediately — same categories as the
					Shopynn mobile app.
				</Typography>

				{saving ? <LinearProgress className="mb-2 rounded" sx={{ height: 3 }} /> : null}

				<Paper
					className="flex flex-auto flex-col overflow-hidden rounded-t-lg shadow-1 rounded-b-none max-w-3xl"
					elevation={0}
				>
					<Tabs
						value={tab}
						onChange={(_, v: NotifTab) => setTab(v)}
						className="border-b border-divider px-2"
					>
						<Tab value="inventory" label={`Inventory & sales (${inventoryOn})`} />
						<Tab value="operations" label={`Operations (${operationsOn})`} />
					</Tabs>

					<List disablePadding className="flex-auto overflow-auto">
						{tabRows.map((row, i) => (
							<SettingRow
								key={row.key}
								label={row.label}
								description={row.description}
								icon={row.icon}
								checked={settings[row.key]}
								disabled={saving}
								onChange={() => toggle(row.key)}
								isLast={i === tabRows.length - 1}
							/>
						))}
					</List>

					<Box className="border-t border-divider px-4 py-3">
						<Typography variant="caption" color="text.secondary" className="leading-relaxed">
							Delivery uses your account channels (for example push on mobile). On web, time-sensitive
							items may also appear in the notification panel.
						</Typography>
					</Box>
				</Paper>
			</div>
		</>
	);
}
