import { useEffect, useMemo, useState } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import InputAdornment from '@mui/material/InputAdornment';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import { Controller, useFormContext } from 'react-hook-form';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { useGetWarehousesQuery } from '@/app/(control-panel)/setups/stores/WarehouseApi';
import {
	useCreateExpenseCategoryMutation,
	useGetExpenseCategoriesQuery,
	type ExpenseCategory
} from '../../../ExpenseApi';

/**
 * The basic info tab.
 */
function BasicInfoTab() {
	const methods = useFormContext();
	const { data: warehouses } = useGetWarehousesQuery();
	const { data: categories = [] } = useGetExpenseCategoriesQuery({ includeInactive: true });
	const [createCategory, { isLoading: creatingCategory }] = useCreateExpenseCategoryMutation();
	const [addOpen, setAddOpen] = useState(false);
	const [newName, setNewName] = useState('');
	const [added, setAdded] = useState<ExpenseCategory[]>([]);

	const { control, formState, setValue, watch } = methods;
	const { errors } = formState;
	const selectedId = watch('expense_category_id');
	const selectedName = watch('category');

	useEffect(() => {
		if (selectedId || !selectedName) return;
		const match = categories.find(
			(row) => row.name.toLowerCase() === String(selectedName).trim().toLowerCase()
		);
		if (match) setValue('expense_category_id', match.id, { shouldValidate: true });
	}, [selectedId, selectedName, categories, setValue]);

	const categoryOptions = useMemo(() => {
		const byId = new Map<string, ExpenseCategory>();
		for (const row of categories) {
			if (row.is_active !== false || row.id === selectedId) byId.set(row.id, row);
		}
		for (const row of added) byId.set(row.id, row);
		return [...byId.values()];
	}, [categories, added, selectedId]);

	const saveNewCategory = async () => {
		const name = newName.trim();
		if (!name) return;
		try {
			const created = await createCategory({ name }).unwrap();
			setAdded((prev) => [...prev, created]);
			setValue('expense_category_id', created.id, { shouldDirty: true, shouldValidate: true });
			setValue('category', created.name, { shouldDirty: true });
			setNewName('');
			setAddOpen(false);
		} catch (err) {
			const message = (err as { data?: { message?: string } })?.data?.message;
			toast.error(message || 'Could not add that category.');
		}
	};

	return (
		<div>
			<div className="grid grid-cols-1 sm:grid-cols-2 -mx-1">
				<Controller
					name="expense_date"
					control={control}
					render={({ field }) => (
						<TextField
							{...field}
							value={field.value ? String(field.value).slice(0, 10) : ''}
							className="mt-2 mb-4 mx-1"
							required
							label="Expense date"
							type="date"
							id="expense_date"
							variant="outlined"
							fullWidth
							InputLabelProps={{ shrink: true }}
							inputProps={{ max: format(new Date(), 'yyyy-MM-dd') }}
							error={!!errors.expense_date}
							helperText={errors?.expense_date?.message as string}
						/>
					)}
				/>

				<Controller
					name="amount"
					control={control}
					render={({ field }) => (
						<TextField
							{...field}
							className="mt-2 mb-4 mx-1"
							required
							label="Amount"
							type="number"
							autoFocus
							id="amount"
							variant="outlined"
							fullWidth
							InputProps={{ startAdornment: <InputAdornment position="start">GHS</InputAdornment> }}
							inputProps={{ min: 0, step: '0.01' }}
							error={!!errors.amount}
							helperText={errors?.amount?.message as string}
						/>
					)}
				/>

				<Controller
					name="voucher"
					control={control}
					render={({ field }) => (
						<TextField
							{...field}
							className="mt-2 mb-4 mx-1"
							required
							label="Voucher"
							id="voucher"
							variant="outlined"
							fullWidth
							error={!!errors.voucher}
							helperText={errors?.voucher?.message as string}
						/>
					)}
				/>

				<Controller
					name="expensed_by"
					control={control}
					render={({ field }) => (
						<TextField
							{...field}
							className="mt-2 mb-4 mx-1"
							required
							label="Expensed By"
							id="expensed_by"
							variant="outlined"
							fullWidth
							error={!!errors.expensed_by}
							helperText={errors?.expensed_by?.message as string}
						/>
					)}
				/>
			</div>

			<div className="grid grid-cols-1 sm:grid-cols-2 -mx-1">
				<Controller
					name="expense_category_id"
					control={control}
					defaultValue=""
					render={({ field: { onChange, value } }) => (
						<Box className="mt-2 mb-4 mx-1 flex items-start gap-2">
							<Autocomplete
								fullWidth
								options={categoryOptions}
								value={categoryOptions.find((row) => row.id === value) ?? null}
								onChange={(_event, option) => {
									onChange(option?.id ?? '');
									setValue('category', option?.name ?? '', { shouldDirty: true });
								}}
								getOptionLabel={(option) => option.name}
								isOptionEqualToValue={(option, selected) => option.id === selected.id}
								renderInput={(params) => (
									<TextField
										{...params}
										required
										placeholder="Select a category"
										label="Category"
										variant="outlined"
										error={!!errors.expense_category_id}
										helperText={errors?.expense_category_id?.message as string}
										InputLabelProps={{ shrink: true }}
									/>
								)}
							/>
							<Button
								type="button"
								variant="outlined"
								className="shrink-0 mt-1"
								onClick={() => setAddOpen(true)}
							>
								Add
							</Button>
						</Box>
					)}
				/>

				<Controller
					name="warehouse"
					control={control}
					defaultValue=""
					render={({ field: { onChange, value } }) => (
						<Autocomplete
							fullWidth
							className="mt-2 mb-4 mx-1"
							options={warehouses?.map((w) => w.name) ?? []}
							value={value || null}
							onChange={(_event, newValue) => onChange(newValue ?? '')}
							renderInput={(params) => (
								<TextField
									{...params}
									placeholder="Select warehouse"
									label="Warehouse"
									variant="outlined"
									InputLabelProps={{
										shrink: true
									}}
								/>
							)}
						/>
					)}
				/>
			</div>

			<Controller
				name="note"
				control={control}
				render={({ field }) => (
					<TextField
						{...field}
						className="mt-2 mb-4"
						id="note"
						label="Description"
						required
						type="text"
						multiline
						rows={2}
						variant="outlined"
						fullWidth
						error={!!errors.note}
						helperText={(errors?.note?.message as string) ?? 'At least 5 characters'}
					/>
				)}
			/>
			<Dialog open={addOpen} onClose={() => setAddOpen(false)} fullWidth maxWidth="xs">
				<DialogTitle>New category</DialogTitle>
				<DialogContent>
					<TextField
						autoFocus
						fullWidth
						label="Name"
						value={newName}
						onChange={(event) => setNewName(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter') {
								event.preventDefault();
								saveNewCategory();
							}
						}}
						placeholder="e.g. Marketing"
						sx={{ mt: 1 }}
					/>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setAddOpen(false)}>Cancel</Button>
					<Button variant="contained" disabled={!newName.trim() || creatingCategory} onClick={saveNewCategory}>
						{creatingCategory ? 'Saving…' : 'Save'}
					</Button>
				</DialogActions>
			</Dialog>
		</div>
	);
}

export default BasicInfoTab;
