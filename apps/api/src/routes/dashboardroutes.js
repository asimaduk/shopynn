import express from "express";
import {
    getDashboard,
    getProfitAndLoss,
    getCashFlow,
    getCashbook,
    createCashbookEntry,
    exportReportPdf,
    exportReportExcel,
} from "../controllers/dashboard.js";
import { getAccountantPack } from "../controllers/accountantPack.js";
import auth from "../middleware/auth.js";
import requireActiveSubscription from "../middleware/requireActiveSubscription.js";
import requireFeature from "../middleware/requireFeature.js";
import { requirePermission } from "../middleware/requirePermission.js";

const router = express.Router();

router.get(
    "/accountant-pack",
    auth,
    requireActiveSubscription,
    requireFeature("reports.export"),
    requirePermission("reports.export"),
    getAccountantPack
);
router.get(
    "/profit-and-loss",
    auth,
    requireActiveSubscription,
    requireFeature("reports.view"),
    requirePermission("reports.view"),
    getProfitAndLoss
);
router.get(
    "/cash-flow",
    auth,
    requireActiveSubscription,
    requireFeature("reports.view"),
    requirePermission("reports.view"),
    getCashFlow
);
router.get(
    "/cashbook",
    auth,
    requireActiveSubscription,
    requireFeature("reports.view"),
    requirePermission("reports.view"),
    getCashbook
);
router.post(
    "/cashbook/entries",
    auth,
    requireActiveSubscription,
    requirePermission("expenses.create"),
    createCashbookEntry
);
router.post(
    "/reports/export.pdf",
    auth,
    requireActiveSubscription,
    requireFeature("reports.export"),
    requirePermission("reports.export"),
    exportReportPdf
);
router.post(
    "/reports/export.xlsx",
    auth,
    requireActiveSubscription,
    requireFeature("reports.export"),
    requirePermission("reports.export"),
    exportReportExcel
);
router.get(
    "/",
    auth,
    requireActiveSubscription,
    requireFeature("dashboard.view"),
    requirePermission("dashboard.view"),
    getDashboard
);

export default router;
