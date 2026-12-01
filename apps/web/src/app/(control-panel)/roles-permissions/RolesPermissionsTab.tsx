'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import GlobalStyles from '@mui/material/GlobalStyles';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import FuseLoading from '@fuse/core/FuseLoading';
import useUser from '@auth/useUser';
import { hasPermissionCodes } from '@auth/permissions';
import { useSnackbar } from 'notistack';
import { useGetRolesQuery } from '../apps/settings/users/UsersApi';
import type { Role } from '../apps/settings/users/UsersApi';
import {
	useGetPermissionsQuery,
	useGetRolePermissionsQuery,
	useCreateRoleMutation,
	useUpdateRoleMutation,
	useDeleteRoleMutation
} from './RolesPermissionsApi';
import { appConfirm } from '@/utils/appConfirm';
import RolesPermissionsHeader from './RolesPermissionsHeader';
import RolesPermissionsTable, { type RoleRowAction } from './RolesPermissionsTable';

/** Built-in roles the API refuses to edit or delete. */
const isSystemRole = (role: { name?: string | null }) =>
	['super admin', 'customer'].includes(String(role?.name ?? '').trim().toLowerCase());

/** Parity with mobile Admin → Roles & Permissions — `/api/roles`, `/api/permissions`. */
export default function RolesPermissionsTab() {
	const { data: user } = useUser();
	const { enqueueSnackbar } = useSnackbar();
	const { data: roles = [], isLoading: rolesLoading, isFetching: rolesFetching, refetch: refetchRoles } =
		useGetRolesQuery();
	const { data: allPermissions = [], isLoading: permsLoading } = useGetPermissionsQuery();

	const [editorOpen, setEditorOpen] = useState(false);
	const [editingRole, setEditingRole] = useState<Role | null>(null);
	const [roleName, setRoleName] = useState('');
	const [roleDescription, setRoleDescription] = useState('');
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [permSearch, setPermSearch] = useState('');

	const editingId = editingRole?.id ?? '';
	const { data: loadedRolePerms = [], isFetching: loadingRolePerms } = useGetRolePermissionsQuery(editingId, {
		skip: !editorOpen || !editingId
	});

	const [createRole, { isLoading: creating }] = useCreateRoleMutation();
	const [updateRole, { isLoading: updating }] = useUpdateRoleMutation();
	const [deleteRole, { isLoading: deleting }] = useDeleteRoleMutation();

	const canCreate = hasPermissionCodes(user, ['roles.create', 'users.roles.create']);
	const canUpdate = hasPermissionCodes(user, ['roles.update', 'users.roles.update']);
	const canDelete = hasPermissionCodes(user, ['roles.delete', 'users.roles.delete']);

	const filteredPermissions = useMemo(() => {
		const q = permSearch.trim().toLowerCase();
		if (!q) return allPermissions;
		return allPermissions.filter((p) => {
			const label = String(p?.name ?? p?.code ?? p?.id ?? '').toLowerCase();
			const desc = String(p?.description ?? '').toLowerCase();
			return label.includes(q) || desc.includes(q);
		});
	}, [allPermissions, permSearch]);

	const openCreate = useCallback(() => {
		if (!canCreate) {
			enqueueSnackbar('You cannot create roles.', { variant: 'warning' });
			return;
		}
		setEditingRole(null);
		setRoleName('');
		setRoleDescription('');
		setSelectedIds([]);
		setPermSearch('');
		setEditorOpen(true);
	}, [canCreate, enqueueSnackbar]);

	const openEdit = useCallback(
		(role: Role) => {
			if (!canUpdate) {
				enqueueSnackbar('You cannot update roles.', { variant: 'warning' });
				return;
			}
			setEditingRole(role);
			setRoleName(String(role?.name ?? '').trim());
			setRoleDescription(String(role?.description ?? '').trim());
			setSelectedIds([]);
			setPermSearch('');
			setEditorOpen(true);
		},
		[canUpdate, enqueueSnackbar]
	);

	useEffect(() => {
		if (!editorOpen) return;
		if (!editingRole?.id) {
			setSelectedIds([]);
		}
	}, [editorOpen, editingRole?.id]);

	useEffect(() => {
		if (!editorOpen || !editingRole?.id) return;
		if (loadingRolePerms) return;
		setSelectedIds(loadedRolePerms.map((p) => p.id).filter(Boolean));
	}, [editorOpen, editingRole?.id, loadingRolePerms, loadedRolePerms]);

	const togglePerm = useCallback((id: string) => {
		setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
	}, []);

	const toggleAll = useCallback(() => {
		const allIds = filteredPermissions.map((p) => p.id).filter(Boolean);
		const allOn = allIds.length > 0 && allIds.every((id) => selectedIds.includes(id));
		setSelectedIds(allOn ? [] : allIds);
	}, [filteredPermissions, selectedIds]);

	const save = useCallback(async () => {
		const name = roleName.trim();
		if (!name) {
			enqueueSnackbar('Enter a role name.', { variant: 'warning' });
			return;
		}
		if (selectedIds.length === 0) {
			enqueueSnackbar('Select at least one permission.', { variant: 'warning' });
			return;
		}
		const description = roleDescription.trim() || null;
		try {
			if (editingRole?.id) {
				if (!canUpdate) {
					enqueueSnackbar('You cannot update roles.', { variant: 'warning' });
					return;
				}
				await updateRole({ id: editingRole.id, name, description, permission_ids: selectedIds }).unwrap();
			} else {
				if (!canCreate) {
					enqueueSnackbar('You cannot create roles.', { variant: 'warning' });
					return;
				}
				await createRole({ name, description, permission_ids: selectedIds }).unwrap();
			}
			setEditorOpen(false);
			refetchRoles();
			enqueueSnackbar('Role saved.', { variant: 'success' });
		} catch (e: any) {
			const msg = e?.data?.message || e?.message || 'Failed to save role.';
			enqueueSnackbar(String(msg), { variant: 'error' });
		}
	}, [
		roleName,
		roleDescription,
		selectedIds,
		editingRole,
		canCreate,
		canUpdate,
		createRole,
		updateRole,
		refetchRoles,
		enqueueSnackbar
	]);

	const remove = useCallback(
		async (role: Role) => {
			if (!canDelete) {
				enqueueSnackbar('You cannot delete roles.', { variant: 'warning' });
				return;
			}
			const id = role?.id;
			if (!id) return;
			const ok = await appConfirm({
				title: 'Delete role?',
				message: `"${role?.name ?? id}" will be removed.`,
				confirmLabel: 'Delete',
				destructive: true
			});
			if (!ok) return;
			try {
				await deleteRole(id).unwrap();
				refetchRoles();
				enqueueSnackbar('Role deleted.', { variant: 'success' });
			} catch (e: any) {
				const msg = e?.data?.message || e?.message || 'Failed to delete role.';
				enqueueSnackbar(String(msg), { variant: 'error' });
			}
		},
		[canDelete, deleteRole, refetchRoles, enqueueSnackbar]
	);

	const handleAction = useCallback(
		(action: RoleRowAction, row: Role) => {
			if (action === 'edit') openEdit(row);
			else if (action === 'delete') remove(row);
		},
		[openEdit, remove]
	);

	const loading = rolesLoading || permsLoading;
	const saving = creating || updating;

	if (loading) {
		return (
			<Box className="flex min-h-[320px] items-center justify-center p-8">
				<FuseLoading />
			</Box>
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
				<RolesPermissionsHeader
					roleCount={roles.length}
					permissionCount={allPermissions.length}
					isLoading={rolesFetching}
					canCreate={canCreate}
					onCreate={openCreate}
				/>

				<Typography color="text.secondary" className="mb-3 max-w-2xl text-sm">
					Create roles and map permissions for staff. System roles like Owner are locked.
				</Typography>

				<div className="flex flex-auto flex-col min-h-0">
					<RolesPermissionsTable
						data={roles}
						isLoading={rolesFetching}
						canUpdate={canUpdate}
						canDelete={canDelete}
						busy={deleting}
						isSystemRole={isSystemRole}
						onAction={handleAction}
					/>
				</div>
			</div>

			<Dialog open={editorOpen} onClose={() => setEditorOpen(false)} maxWidth="sm" fullWidth scroll="paper">
				<DialogTitle>{editingRole ? 'Edit role' : 'New role'}</DialogTitle>
				<DialogContent className="flex flex-col gap-3 pt-2">
					<Box className="flex flex-col gap-1">
						<TextField
							autoFocus
							label="Role name"
							value={roleName}
							onChange={(e) => setRoleName(e.target.value)}
							fullWidth
							margin="none"
							size="small"
						/>
						<TextField
							className="mt-3"
							label="Description"
							value={roleDescription}
							onChange={(e) => setRoleDescription(e.target.value)}
							fullWidth
							margin="none"
							size="small"
							minRows={2}
							placeholder="Optional — what this role is for"
							inputProps={{ maxLength: 255 }}
							helperText={`${roleDescription.length}/255`}
						/>
					</Box>
					<Box className="flex flex-col gap-1">
						<Box className="flex items-center justify-between gap-8">
							<Typography variant="subtitle2">
								Permissions ({allPermissions.filter((p) => selectedIds.includes(p.id)).length} selected)
							</Typography>
							<Button size="small" onClick={toggleAll}>
								{filteredPermissions.length > 0 &&
								filteredPermissions.every((p) => selectedIds.includes(p.id))
									? 'Clear all'
									: 'Select all'}
							</Button>
						</Box>
						<TextField
							size="small"
							label="Filter permissions"
							value={permSearch}
							onChange={(e) => setPermSearch(e.target.value)}
							fullWidth
							margin="none"
						/>
					</Box>
					{editingId && loadingRolePerms ? (
						<Box className="flex justify-center py-24">
							<CircularProgress size={28} />
						</Box>
					) : (
						<Box className="max-h-[360px] overflow-y-auto pr-8">
							{filteredPermissions.map((p) => (
								<FormControlLabel
									key={p.id}
									className="mr-0 -ml-2 block py-0"
									sx={{ my: 0, minHeight: 36, alignItems: 'center' }}
									control={
										<Checkbox
											size="small"
											checked={selectedIds.includes(p.id)}
											onChange={() => togglePerm(p.id)}
											disabled={editingRole ? !canUpdate : !canCreate}
										/>
									}
									label={
										<Typography variant="body2" component="span" className="font-medium">
											{p.name?.trim() ? p.name : '—'}
										</Typography>
									}
								/>
							))}
						</Box>
					)}
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setEditorOpen(false)}>Cancel</Button>
					<Button
						variant="contained"
						onClick={save}
						disabled={saving || Boolean(editingId && loadingRolePerms)}
					>
						{saving ? 'Saving…' : 'Save'}
					</Button>
				</DialogActions>
			</Dialog>
		</>
	);
}
