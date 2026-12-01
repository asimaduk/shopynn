'use client';

import { useMemo } from 'react';
import { type MRT_ColumnDef } from 'material-react-table';
import DataTable from 'src/components/data-table/DataTable';
import Chip from '@mui/material/Chip';
import MenuItem from '@mui/material/MenuItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import Paper from '@mui/material/Paper';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import type { Role } from '../apps/settings/users/UsersApi';

export type RoleRowAction = 'edit' | 'delete';

type RolesPermissionsTableProps = {
	data: Role[];
	isLoading: boolean;
	canUpdate: boolean;
	canDelete: boolean;
	busy?: boolean;
	isSystemRole: (role: Role) => boolean;
	onAction: (action: RoleRowAction, row: Role) => void;
};

function RolesPermissionsTable({
	data,
	isLoading,
	canUpdate,
	canDelete,
	busy,
	isSystemRole,
	onAction
}: RolesPermissionsTableProps) {
	const columns = useMemo<MRT_ColumnDef<Role>[]>(
		() => [
			{
				accessorKey: 'name',
				header: 'Role',
				enableColumnFilter: false,
				muiTableHeadCellProps: { sx: { pl: 3 } },
				muiTableBodyCellProps: { sx: { pl: 3 } },
				Cell: ({ row }) => {
					const system = isSystemRole(row.original);
					return (
						<div>
							<div className="flex flex-wrap items-center gap-2">
								<span className="font-medium">{row.original.name || row.original.id}</span>
								{system ? (
									<Chip
										size="small"
										label={
											String(row.original.name || '')
												.trim()
												.toLowerCase() === 'super admin'
												? 'Owner'
												: 'System'
										}
										variant="outlined"
									/>
								) : null}
							</div>
							{row.original.description ? (
								<div className="text-sm opacity-60 mt-0.5">{row.original.description}</div>
							) : null}
						</div>
					);
				}
			},
			{
				accessorKey: 'user_count',
				header: 'Users',
				size: 100,
				accessorFn: (row) => row.user_count ?? 0,
				Cell: ({ row }) => (
					<span className="tabular-nums">{row.original.user_count ?? '—'}</span>
				)
			}
		],
		[isSystemRole]
	);

	return (
		<Paper
			className="flex flex-col flex-auto shadow-1 rounded-t-lg overflow-hidden rounded-b-none w-full h-full"
			elevation={0}
		>
			<DataTable
				data={data}
				columns={columns}
				initialState={{
					density: 'compact',
					showColumnFilters: false,
					showGlobalFilter: true,
					sorting: [{ id: 'name', desc: false }]
				}}
				state={{ isLoading }}
				enableRowSelection={false}
				enableRowActions
				muiTableBodyRowProps={({ row }) => {
					const system = isSystemRole(row.original);
					return {
						onClick: () => {
							if (!system && canUpdate) onAction('edit', row.original);
						},
						sx: { cursor: !system && canUpdate ? 'pointer' : 'default' }
					};
				}}
				renderRowActionMenuItems={({ row, closeMenu }) => {
					const r = row.original;
					if (isSystemRole(r)) {
						return [
							<MenuItem key="locked" disabled>
								<ListItemIcon>
									<FuseSvgIcon size={20}>heroicons-outline:lock-closed</FuseSvgIcon>
								</ListItemIcon>
								{String(r.name || '')
									.trim()
									.toLowerCase() === 'super admin'
									? 'Owner · not editable'
									: 'System role · not editable'}
							</MenuItem>
						];
					}
					return [
						<MenuItem
							key="edit"
							disabled={!canUpdate || busy}
							onClick={() => {
								closeMenu();
								onAction('edit', r);
							}}
						>
							<ListItemIcon>
								<FuseSvgIcon size={20}>heroicons-outline:pencil</FuseSvgIcon>
							</ListItemIcon>
							Edit role
						</MenuItem>,
						<MenuItem
							key="delete"
							disabled={!canDelete || busy}
							onClick={() => {
								closeMenu();
								onAction('delete', r);
							}}
						>
							<ListItemIcon>
								<FuseSvgIcon size={20}>heroicons-outline:trash</FuseSvgIcon>
							</ListItemIcon>
							Delete
						</MenuItem>
					];
				}}
			/>
		</Paper>
	);
}

export default RolesPermissionsTable;
