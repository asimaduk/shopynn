'use client';

import { useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import GlobalStyles from '@mui/material/GlobalStyles';
import ExpensesHeader from './ExpensesHeader';
import ExpensesTable from './ExpensesTable';
import { useGetExpensesQuery, type Expense } from './ExpenseApi';
import { DATE_PRESET_OPTIONS, type DatePresetId } from '../reports/reportDateRange';

function inclusiveEndLabel(exclusiveEnd: string): string {
	const d = new Date(`${exclusiveEnd}T00:00`);
	if (Number.isNaN(d.getTime())) return exclusiveEnd;
	d.setDate(d.getDate() - 1);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Expenses list page — shared query for header summary and table.
 * Query params from By category: category, startDate, endDate, preset.
 */
function Expenses() {
	const router = useRouter();
	const searchParams = useSearchParams();
	const category = searchParams.get('category')?.trim() || '';
	const startDate = searchParams.get('startDate')?.trim() || '';
	const endDate = searchParams.get('endDate')?.trim() || '';
	const preset = searchParams.get('preset')?.trim() || '';

	const listArg = useMemo(() => {
		if (!category && !(startDate && endDate)) return undefined;
		return {
			...(category ? { category } : {}),
			...(startDate && endDate ? { startDate, endDate } : {})
		};
	}, [category, startDate, endDate]);

	const { data: expenses = [], isLoading } = useGetExpensesQuery(listArg);

	const filterLabel = useMemo(() => {
		if (!category && !(startDate && endDate)) return null;
		const presetLabel = DATE_PRESET_OPTIONS.find((o) => o.id === (preset as DatePresetId))?.label;
		const range =
			preset && preset !== 'custom' && presetLabel
				? presetLabel
				: startDate && endDate
					? `${startDate} – ${inclusiveEndLabel(endDate)}`
					: null;
		return [category, range].filter(Boolean).join(' · ');
	}, [category, startDate, endDate, preset]);

	const tableRows = useMemo<Expense[]>(
		() =>
			expenses.map((e) => {
				const creatorName = `${e.creator_first_name ?? ''} ${e.creator_last_name ?? ''}`.trim();
				const raw = String(e.expensed_by ?? '').trim();
				const looksLikeUserId =
					/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);
				return {
					...e,
					expensed_by: !raw || looksLikeUserId ? creatorName || undefined : raw
				};
			}),
		[expenses]
	);

	const { expenseCount, expenseTotal } = useMemo(() => {
		const count = tableRows.length;
		const total = tableRows.reduce((sum, e) => sum + Number(e.amount ?? 0), 0);
		return { expenseCount: count, expenseTotal: total };
	}, [tableRows]);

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
				<ExpensesHeader
					expenseCount={expenseCount}
					expenseTotal={expenseTotal}
					isLoading={isLoading}
					filterLabel={filterLabel}
					onClearFilter={filterLabel ? () => router.push('/expenses') : undefined}
				/>
				<ExpensesTable data={tableRows} isLoading={isLoading} />
			</div>
		</>
	);
}

export default Expenses;
