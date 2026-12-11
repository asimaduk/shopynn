'use client';

import { useMemo } from 'react';
import Alert from '@mui/material/Alert';
import useUser from '@auth/useUser';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import Box from '@mui/material/Box';
import { alpha } from '@mui/material/styles';
import MenuItem from '@mui/material/MenuItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import Typography from '@mui/material/Typography';
import { Paper } from '@mui/material';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import useNavigate from '@fuse/hooks/useNavigate';
import { SystemUser, useGetUsersQuery, useDisableUserMutation } from './UsersApi';
import toast from 'react-hot-toast';
import UsersHeader from './UsersHeader';

function userLabel(row: SystemUser) {
	return `${row.first_name || ''} ${row.last_name || ''}`.trim() || '—';
}

function userStatus(row: SystemUser): { label: string; tone: 'success' | 'error' | 'neutral' } {
	if (row.deleted === true) return { label: 'Deleted', tone: 'error' };
	if (row.is_active === false) return { label: 'Disabled', tone: 'neutral' };
	return { label: 'Active', tone: 'success' };
}

function UserStatusPill({ user }: { user: SystemUser }) {
	const { label, tone } = userStatus(user);
	return (
		<Box
			component="span"
			sx={(theme) => {
				const main = tone === 'neutral' ? theme.palette.text.secondary : theme.palette[tone].main;
				return {
					display: 'inline-flex',
					alignItems: 'center',
					gap: '6px',
					height: 22,
					px: 1,
					borderRadius: '999px',
					border: '1px solid',
					borderColor: alpha(main, 0.28),
					backgroundColor: alpha(main, theme.palette.mode === 'dark' ? 0.22 : 0.1),
					color: tone === 'neutral' ? theme.palette.text.secondary : theme.palette[tone].dark,
					fontSize: 12,
					fontWeight: 600,
					lineHeight: 1,
					letterSpacing: '0.01em',
					whiteSpace: 'nowrap',
					'&::before': {
						content: '""',
						width: 6,
						height: 6,
						borderRadius: '50%',
						backgroundColor: main,
						flexShrink: 0
					}
				};
			}}
		>
			{label}
		</Box>
	);
}

function UsersTab() {
	const navigate = useNavigate();
	const { data: authUser } = useUser();
	const callerIsOwner = (authUser?.settings?.roles || []).some(
		(r) => String(r?.name || '').trim().toLowerCase() === 'super admin'
	);
	const planUsage = authUser?.company?.plan_usage ?? authUser?.company?.subscription?.limits;
	const userAddBlocked = Boolean(planUsage && planUsage.userCount >= planUsage.maxUsers);

	const { data: users, isLoading } = useGetUsersQuery(undefined, { refetchOnMountOrArgChange: true });
	const [disableUser] = useDisableUserMutation();

	const rows = (users ?? []).filter((user) => !authUser?.id || user.id !== authUser.id);
	const { userCount, activeCount, disabledCount } = useMemo(() => {
		const userCount = rows.length;
		const activeCount = rows.filter((u) => u.is_active !== false).length;
		return { userCount, activeCount, disabledCount: userCount - activeCount };
	}, [rows]);

	const columns = useMemo<MRT_ColumnDef<SystemUser>[]>(
		() => [
			{
				accessorKey: 'first_name',
				header: 'Name',
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				accessorFn: (row) => userLabel(row),
				Cell: ({ row }) => (
					<Typography
						component={Link}
						to={`/users/staff/${row.original.id}/view`}
						className="font-semibold"
						sx={{ textDecoration: 'underline', display: 'inline-block' }}
					>
						{userLabel(row.original)}
					</Typography>
				)
			},
			{
				accessorKey: 'email',
				header: 'Email',
				accessorFn: (row) => row.email || '—'
			},
			{
				accessorKey: 'roles',
				header: 'Role',
				accessorFn: (row) => row.roles?.map(r=> r.name).join(', ') || '—'
			},
			{
				accessorKey: 'warehouse_name',
				header: 'Warehouse',
				accessorFn: (row) => row.warehouse_name || '—'
			},
			{
				id: 'is_active',
				header: 'Status',
				accessorFn: (row) => userStatus(row).label,
				Cell: ({ row }) => <UserStatusPill user={row.original} />
			},
			{
				accessorKey: 'created_at',
				header: 'Created',
				accessorFn: (row) =>
					row.created_at
						? new Date(row.created_at).toLocaleDateString('en-US', {
								month: 'short',
								day: 'numeric',
								year: 'numeric'
							})
						: '—'
			}
		],
		[]
	);

	const handleToggleActive = async (user: SystemUser) => {
		try {
			await disableUser({ id: user.id, is_active: !user.is_active }).unwrap();
			toast.success(user.is_active ? 'User disabled' : 'User enabled');
		} catch {
			toast.error('Failed to update user');
		}
	};

	return (
		<div className="w-full h-full flex flex-col px-4">
			{userAddBlocked && planUsage ? (
				<Alert severity="warning" className="mt-4 shrink-0">
					You are using {planUsage.userCount} of {planUsage.maxUsers} users allowed on your{' '}
					{planUsage.tierDisplay ?? 'current'} plan. Remove a user or upgrade to add more.
				</Alert>
			) : null}
			<UsersHeader
				userCount={userCount}
				activeCount={activeCount}
				disabledCount={disabledCount}
				isLoading={isLoading}
				addBlocked={userAddBlocked}
			/>

			<Paper className="flex flex-col flex-auto shadow-1 rounded-t-lg overflow-hidden rounded-b-none w-full h-full" elevation={0}>
				<DataTable
					data={rows}
					columns={columns}
					initialState={{
						density: 'compact',
						showColumnFilters: false,
						showGlobalFilter: true
					}}
					state={{ isLoading }}
					enableRowSelection={false}
					enableRowActions
					renderRowActionMenuItems={({ row, closeMenu }) => {
						if (row.original.deleted === true) {
							return [];
						}
						const rowIsOwner = (row.original.roles || []).some(
							(r) => String(r?.name || '').trim().toLowerCase() === 'super admin'
						);
						const isSelf =
							Boolean(authUser?.email) &&
							Boolean(row.original.email) &&
							row.original.email.trim().toLowerCase() === authUser.email.trim().toLowerCase();
						const canToggle = !isSelf && (!rowIsOwner || callerIsOwner);
						const items = [
							<MenuItem
								key={row.original.id}
								onClick={() => {
									closeMenu();
									navigate(`/users/staff/${row.original.id}`);
								}}
							>
								<ListItemIcon>
									<FuseSvgIcon size={20}>heroicons-outline:pencil-square</FuseSvgIcon>
								</ListItemIcon>
								Edit
							</MenuItem>
						];
						if (canToggle) {
							items.push(
								<MenuItem
									key="toggle"
									onClick={() => {
										handleToggleActive(row.original);
										closeMenu();
									}}
								>
									<ListItemIcon>
										<FuseSvgIcon size={20}>
											{row.original.is_active !== false
												? 'heroicons-outline:no-symbol'
												: 'heroicons-outline:check-circle'}
										</FuseSvgIcon>
									</ListItemIcon>
									{row.original.is_active !== false ? 'Disable user' : 'Enable user'}
								</MenuItem>
							);
						}
						return items;
					}}
				/>
			</Paper>
		</div>
	);
}

export default UsersTab;
