'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';
import useUser from '@auth/useUser';
import { hasPermissionCodes } from '@auth/permissions';
import FuseLoading from '@fuse/core/FuseLoading';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import PageBreadcrumb from 'src/components/PageBreadcrumb';
import {
	useCreateExpenseCategoryMutation,
	useDeleteExpenseCategoryMutation,
	useGetExpenseCategoriesQuery,
	useUpdateExpenseCategoryMutation,
	type ExpenseCategory
} from '../ExpenseApi';

function apiMessage(err: unknown, fallback: string) {
	return (err as { data?: { message?: string } })?.data?.message || fallback;
}

function ExpenseCategories() {
	const { data: user } = useUser();
	const canCreate = hasPermissionCodes(user, 'expenses.create');
	const canUpdate = hasPermissionCodes(user, ['expenses.update', 'expenses.create']);
	const { data: categories = [], isLoading, isError } = useGetExpenseCategoriesQuery({ includeInactive: true });
	const [createCategory, { isLoading: creating }] = useCreateExpenseCategoryMutation();
	const [updateCategory] = useUpdateExpenseCategoryMutation();
	const [deleteCategory] = useDeleteExpenseCategoryMutation();
	const [name, setName] = useState('');
	const [editing, setEditing] = useState<ExpenseCategory | null>(null);
	const [editName, setEditName] = useState('');

	const addCategory = async () => {
		const next = name.trim();
		if (!next) return;
		try {
			await createCategory({ name: next }).unwrap();
			setName('');
			toast.success('Category added.');
		} catch (err) {
			toast.error(apiMessage(err, 'Could not add that category.'));
		}
	};

	const saveRename = async () => {
		if (!editing) return;
		try {
			await updateCategory({ id: editing.id, name: editName.trim() }).unwrap();
			setEditing(null);
			toast.success('Category renamed. Expenses keep this category.');
		} catch (err) {
			toast.error(apiMessage(err, 'Could not rename that category.'));
		}
	};

	const toggleActive = async (row: ExpenseCategory) => {
		try {
			await updateCategory({ id: row.id, is_active: row.is_active === false }).unwrap();
		} catch (err) {
			toast.error(apiMessage(err, 'Could not update that category.'));
		}
	};

	const remove = async (row: ExpenseCategory) => {
		try {
			await deleteCategory(row.id).unwrap();
			toast.success('Category deleted.');
		} catch (err) {
			toast.error(apiMessage(err, 'Could not delete that category.'));
		}
	};

	return (
		<div className="h-full min-h-0 w-full overflow-y-auto px-4 pb-8">
			<div className="flex w-full shrink-0 flex-col gap-3 py-6 sm:py-8">
				<motion.span initial={{ x: -20 }} animate={{ x: 0, transition: { delay: 0.2 } }}>
					<div>
						<PageBreadcrumb className="mb-2" />
						<Typography className="text-4xl font-extrabold leading-none tracking-tight">Categories</Typography>
						<Typography variant="body1" color="text.secondary" className="mt-1 font-medium">
							The same list on the web and the phone. Each expense stays tied to the category you pick.
						</Typography>
					</div>
				</motion.span>
			</div>

			{canCreate ? (
				<Paper elevation={0} className="mb-4 rounded-lg p-4" sx={{ border: 1, borderColor: 'divider' }}>
					<Box className="flex flex-col gap-2 sm:flex-row sm:items-center">
						<TextField
							fullWidth
							size="small"
							label="New category"
							value={name}
							onChange={(event) => setName(event.target.value)}
							onKeyDown={(event) => {
								if (event.key === 'Enter') addCategory();
							}}
							placeholder="e.g. Fuel"
						/>
						<Button variant="contained" disabled={!name.trim() || creating} onClick={addCategory} className="shrink-0">
							{creating ? 'Adding…' : 'Add'}
						</Button>
					</Box>
				</Paper>
			) : null}

			{isLoading ? (
				<FuseLoading />
			) : isError ? (
				<Paper elevation={0} className="rounded-lg p-6" sx={{ border: 1, borderColor: 'divider' }}>
					<Typography color="error">Could not load categories.</Typography>
				</Paper>
			) : (
				<Paper elevation={0} className="rounded-lg overflow-hidden" sx={{ border: 1, borderColor: 'divider' }}>
					{categories.map((row, index) => (
						<Box
							key={row.id}
							className="flex items-center gap-3 px-4 py-3"
							sx={{ borderTop: index === 0 ? 0 : 1, borderColor: 'divider', opacity: row.is_active === false ? 0.55 : 1 }}
						>
							<Box className="min-w-0 flex-1">
								<Typography className="font-semibold truncate">{row.name}</Typography>
								<Typography variant="body2" color="text.secondary">
									{row.expense_count} {row.expense_count === 1 ? 'expense' : 'expenses'}
									{row.is_active === false ? ' · Hidden' : ''}
								</Typography>
							</Box>
							{canUpdate ? (
								<Box className="flex shrink-0 items-center gap-1">
									<IconButton aria-label="Rename" onClick={() => { setEditing(row); setEditName(row.name); }}>
										<FuseSvgIcon size={18}>heroicons-outline:pencil</FuseSvgIcon>
									</IconButton>
									<Button size="small" color="inherit" onClick={() => toggleActive(row)}>
										{row.is_active === false ? 'Show' : 'Hide'}
									</Button>
									{row.expense_count === 0 ? (
										<Button size="small" color="error" onClick={() => remove(row)}>
											Delete
										</Button>
									) : null}
								</Box>
							) : null}
						</Box>
					))}
				</Paper>
			)}

			<Dialog open={Boolean(editing)} onClose={() => setEditing(null)} fullWidth maxWidth="xs">
				<DialogTitle>Rename category</DialogTitle>
				<DialogContent>
					<TextField
						autoFocus
						fullWidth
						label="Name"
						value={editName}
						onChange={(event) => setEditName(event.target.value)}
						sx={{ mt: 1 }}
					/>
					<Typography variant="body2" color="text.secondary" className="mt-2">
						Expenses already filed here keep this category under the new name.
					</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setEditing(null)}>Cancel</Button>
					<Button variant="contained" disabled={!editName.trim()} onClick={saveRename}>
						Save
					</Button>
				</DialogActions>
			</Dialog>
		</div>
	);
}

export default ExpenseCategories;
