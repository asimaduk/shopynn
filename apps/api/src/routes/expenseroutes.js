import express from "express";
import {
    createExpense,
    createExpenseCategory,
    deleteExpenseCategory,
    getAllExpenses,
    getExpenseById,
    getExpensesByCategory,
    listExpenseCategories,
    updateExpense,
    updateExpenseCategory,
} from "../controllers/expense.js";
import { requireAnyPermission, requirePermission } from "../middleware/requirePermission.js";

const router = express.Router();

router.get('/categories', requirePermission('expenses.view'), listExpenseCategories);
router.post('/categories', requirePermission('expenses.create'), createExpenseCategory);
router.put('/categories/:id', requireAnyPermission('expenses.update', 'expenses.create'), updateExpenseCategory);
router.delete('/categories/:id', requireAnyPermission('expenses.update', 'expenses.create'), deleteExpenseCategory);

router.post('/', requirePermission('expenses.create'), createExpense);
router.get('/summary', requirePermission('expenses.view'), getExpensesByCategory);
router.get('/', requirePermission('expenses.view'), getAllExpenses);
router.get('/:id', requirePermission('expenses.view'), getExpenseById);
router.put('/:id', requireAnyPermission('expenses.update', 'expenses.create'), updateExpense);

export default router;