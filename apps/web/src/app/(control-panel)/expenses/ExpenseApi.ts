import { apiService as api } from 'src/store/apiService';
import { PartialDeep } from 'type-fest';
import ExpenseModel from './models/ExpenseModel';

export const addTagTypes = ['expenses', 'expenseCategories'] as const;

const ExpenseApi = api
	.enhanceEndpoints({
		addTagTypes
	})
	.injectEndpoints({
		endpoints: (build) => ({
			getExpenses: build.query<GetExpensesApiResponse, GetExpensesApiArg>({
				query: (arg) => {
					const params: Record<string, string> = {};
					if (arg && typeof arg === 'object') {
						if (arg.category) params.category = arg.category;
						if (arg.startDate && arg.endDate) {
							params.startDate = arg.startDate;
							params.endDate = arg.endDate;
							params.basis = 'expense_date';
						}
					}
					return {
						url: `/api/expenses`,
						params: Object.keys(params).length ? params : undefined
					};
				},
				providesTags: ['expenses']
			}),
			getExpensesByCategory: build.query<ExpenseCategorySummary, ExpenseCategorySummaryArg>({
				query: (arg) => ({
					url: `/api/expenses/summary`,
					params: arg?.startDate && arg?.endDate ? { startDate: arg.startDate, endDate: arg.endDate } : undefined
				}),
				providesTags: ['expenses']
			}),
			getExpense: build.query<GetExpenseApiResponse, GetExpenseApiArg>({
				query: (productId) => ({
					url: `/api/expenses/${productId}`
				}),
				// providesTags: ['']
			}),
			createExpense: build.mutation<CreateExpenseApiResponse, CreateExpenseApiArg>({
				query: (newExpense) => ({
					url: `/api/expenses`,
					method: 'POST',
					body: ExpenseModel(newExpense)
				}),
				invalidatesTags: ['expenses']
			}),
			updateExpense: build.mutation<CreateExpenseApiResponse, CreateExpenseApiArg>({
				query: (expense) => ({
					url: `/api/expenses/${expense.id}`,
					method: 'PUT',
					body: ExpenseModel(expense)
				}),
				invalidatesTags: ['expenses']
			}),
			getExpenseCategories: build.query<ExpenseCategory[], { includeInactive?: boolean } | void>({
				query: (arg) => ({
					url: `/api/expenses/categories`,
					params: arg?.includeInactive ? { include_inactive: '1' } : undefined
				}),
				providesTags: ['expenseCategories']
			}),
			createExpenseCategory: build.mutation<ExpenseCategory, { name: string }>({
				query: (body) => ({
					url: `/api/expenses/categories`,
					method: 'POST',
					body
				}),
				invalidatesTags: ['expenseCategories', 'expenses']
			}),
			updateExpenseCategory: build.mutation<ExpenseCategory, { id: string; name?: string; is_active?: boolean }>({
				query: ({ id, ...body }) => ({
					url: `/api/expenses/categories/${id}`,
					method: 'PUT',
					body
				}),
				invalidatesTags: ['expenseCategories', 'expenses']
			}),
			deleteExpenseCategory: build.mutation<{ id: string }, string>({
				query: (id) => ({
					url: `/api/expenses/categories/${id}`,
					method: 'DELETE'
				}),
				invalidatesTags: ['expenseCategories']
			}),
		}),
		overrideExisting: false
	});

export default ExpenseApi;

export type GetExpensesApiResponse = /** status 200 OK */ Expense[];
export type GetExpensesApiArg = ExpenseListParams | void;

export type ExpenseListParams = {
	category?: string;
	startDate?: string;
	endDate?: string;
};

export type ExpenseCategoryRow = {
	category: string;
	count: number;
	total: number;
};

export type ExpenseCategorySummary = {
	startDate: string;
	endDate: string;
	total: number;
	count: number;
	categories: ExpenseCategoryRow[];
};

export type ExpenseCategorySummaryArg = { startDate?: string; endDate?: string } | void;

export type GetExpenseApiResponse = /** status 200 OK */ Expense;
export type GetExpenseApiArg = string;

export type CreateExpenseApiResponse = /** status 200 OK */ Expense;
export type CreateExpenseApiArg = PartialDeep<Expense>;

export type Expense = {
	expensed_by?: string;
	id: string;
	amount: number;
	voucher?: string;
	description: string;
	payment_method: string;
	note: string;
	category: string;
	expense_category_id?: string;
	notes: string[];
	warehouse: string;
	expense_date: string;
	created_at: string;
	creator_first_name?: string;
	creator_last_name?: string;
}

export type ExpenseCategory = {
	id: string;
	name: string;
	is_active: boolean;
	sort_order?: number;
	expense_count: number;
};

export const {
	useGetExpenseQuery,
	useGetExpensesQuery,
	useGetExpensesByCategoryQuery,
	useGetExpenseCategoriesQuery,
	useCreateExpenseMutation,
	useUpdateExpenseMutation,
	useCreateExpenseCategoryMutation,
	useUpdateExpenseCategoryMutation,
	useDeleteExpenseCategoryMutation
} = ExpenseApi;

export type ExpenseApiType = {
	[ExpenseApi.reducerPath]: ReturnType<typeof ExpenseApi.reducer>;
};
