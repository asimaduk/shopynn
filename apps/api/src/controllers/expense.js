import { assertOwnRecord } from "../util/tenantScope.js";
import { handleResponse } from "../util/handleresponse.js";
import { createExpenseService, getAllExpensesService, getExpensesByCategoryService, updateExpenseService, getExpenseByIdService } from "../models/expense.js";
import {
    createExpenseCategoryService,
    deleteExpenseCategoryService,
    listExpenseCategoriesService,
    updateExpenseCategoryService,
} from "../models/expenseCategory.js";

const sendExpenseError = (res, next, error) => {
    if (error?.status) return handleResponse(res, error.status, error.message);
    return next(error);
};

export const listExpenseCategories = async (req, res, next) => {
    try {
        const includeInactive = ["1", "true", "yes"].includes(String(req.query.include_inactive || "").toLowerCase());
        const categories = await listExpenseCategoriesService(req.user.tenant_id, { includeInactive });
        handleResponse(res, 200, "Expense categories.", categories);
    } catch (error) {
        sendExpenseError(res, next, error);
    }
};

export const createExpenseCategory = async (req, res, next) => {
    try {
        const category = await createExpenseCategoryService({
            tenant_id: req.user.tenant_id,
            name: req.body?.name,
        });
        handleResponse(res, 201, "Category saved.", category);
    } catch (error) {
        sendExpenseError(res, next, error);
    }
};

export const updateExpenseCategory = async (req, res, next) => {
    try {
        const category = await updateExpenseCategoryService({
            id: req.params.id,
            tenant_id: req.user.tenant_id,
            name: req.body?.name,
            is_active: req.body?.is_active,
        });
        handleResponse(res, 200, "Category updated.", category);
    } catch (error) {
        sendExpenseError(res, next, error);
    }
};

export const deleteExpenseCategory = async (req, res, next) => {
    try {
        const removed = await deleteExpenseCategoryService({
            id: req.params.id,
            tenant_id: req.user.tenant_id,
        });
        handleResponse(res, 200, "Category deleted.", removed);
    } catch (error) {
        sendExpenseError(res, next, error);
    }
};

export const createExpense = async (req, res, next) => {
    try {
        const newExpense = await createExpenseService(req.body);
        handleResponse(res, 201, "Expense creation success.", newExpense);
    } catch (error) {
        sendExpenseError(res, next, error);
    }
}

export const getExpenseById = async (req, res, next) => {
    try {
        await assertOwnRecord(req, "expenses", req.params.id);
        const product = await getExpenseByIdService(req.params.id);
        if(!product) return handleResponse(res, 404, "Not found.")
        handleResponse(res, 200, "Cat found.", product);
    } catch (error) {
        next(error);
    }
}

export const getExpensesByCategory = async (req, res, next) => {
    try {
        const summary = await getExpensesByCategoryService(req.user, req.query);
        handleResponse(res, 200, "Expenses by category.", summary);
    } catch (error) {
        next(error);
    }
}

export const getAllExpenses = async (req, res, next) => {
    try {
        const categories = await getAllExpensesService(req.user, req.query);
        handleResponse(res, 200, "Expenses list.", categories);
    } catch (error) {
        next(error);
    }
}

export const updateExpense = async (req, res, next) => {
    try {
        await assertOwnRecord(req, "expenses", req.params.id);
        req.body.id = req.params.id;
        const updatedExpense = await updateExpenseService(req.body);
        if(!updatedExpense) return handleResponse(res, 404, "Not found.")
        handleResponse(res, 201, "Expense updated.", updatedExpense);
    } catch (error) {
        sendExpenseError(res, next, error);
    }
}