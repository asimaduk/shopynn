import express from "express";
import auth from "../middleware/auth.js";
import requireFeature from "../middleware/requireFeature.js";
import requireVasAccess from "../middleware/requireVasAccess.js";
import { requirePermission } from "../middleware/requirePermission.js";
import requireAdminDb from "../middleware/requireAdminDb.js";
import requireStepUp from "../middleware/requireStepUp.js";
import blockDemoMoney from "../middleware/blockDemoMoney.js";
import { vasCommissionMoneyLimit } from "../middleware/rateLimit.js";
import {
    adminRefundVasTransaction,
    createVasCommissionWithdrawal,
    creditVasWallet,
    createVasDepositRequest,
    getVasCatalog,
    getVasCommissionSummary,
    getVasTransaction,
    getVasWallet,
    inquireVas,
    listAllVasCommissionWithdrawals,
    listAllVasDepositRequests,
    listMyVasCommissionWithdrawals,
    listMyVasDepositRequests,
    listVasBundles,
    listVasCommissionEarnings,
    listVasLedger,
    listVasTransactions,
    payVasCommissionWithdrawal,
    refreshVasTransactionStatus,
    rejectVasCommissionWithdrawal,
    rejectVasDepositRequest,
    transferVasCommissionToFloat,
    vendVas,
} from "../controllers/vas.js";

const router = express.Router();

router.get(
    "/catalog",
    auth,
    requireVasAccess,
    requireFeature("vas.vend"),
    requirePermission("vas.vend"),
    getVasCatalog
);
router.get(
    "/inquire",
    auth,
    requireVasAccess,
    requireFeature("vas.vend"),
    requirePermission("vas.vend"),
    inquireVas
);
router.get(
    "/bundles",
    auth,
    requireVasAccess,
    requireFeature("vas.vend"),
    requirePermission("vas.vend"),
    listVasBundles
);
router.post(
    "/vend",
    auth,
    requireVasAccess,
    requireFeature("vas.vend"),
    requirePermission("vas.vend"),
    vendVas
);

router.get(
    "/transactions",
    auth,
    requireVasAccess,
    requireFeature("vas.wallet.view"),
    requirePermission("vas.wallet.view"),
    listVasTransactions
);
router.get(
    "/transactions/:id",
    auth,
    requireVasAccess,
    requireFeature("vas.wallet.view"),
    requirePermission("vas.wallet.view"),
    getVasTransaction
);
router.get(
    "/transactions/:id/status",
    auth,
    requireVasAccess,
    requireFeature("vas.vend"),
    requirePermission("vas.vend"),
    refreshVasTransactionStatus
);

router.get(
    "/wallet",
    auth,
    requireVasAccess,
    requireFeature("vas.wallet.view"),
    requirePermission("vas.wallet.view"),
    getVasWallet
);
router.get(
    "/wallet/ledger",
    auth,
    requireVasAccess,
    requireFeature("vas.wallet.view"),
    requirePermission("vas.wallet.view"),
    listVasLedger
);
router.post(
    "/wallet/deposit-requests",
    auth,
    requireVasAccess,
    requireFeature("vas.wallet.deposit"),
    requirePermission("vas.wallet.deposit"),
    createVasDepositRequest
);
router.get(
    "/wallet/deposit-requests",
    auth,
    requireVasAccess,
    requireFeature("vas.wallet.view"),
    requirePermission("vas.wallet.view"),
    listMyVasDepositRequests
);

router.get(
    "/commissions/summary",
    auth,
    requireVasAccess,
    requireFeature("vas.wallet.view"),
    requirePermission("vas.wallet.view"),
    getVasCommissionSummary
);
router.get(
    "/commissions/earnings",
    auth,
    requireVasAccess,
    requireFeature("vas.wallet.view"),
    requirePermission("vas.wallet.view"),
    listVasCommissionEarnings
);
router.post(
    "/commissions/to-float",
    auth,
    requireVasAccess,
    requireFeature("vas.commission.to_float"),
    requirePermission("vas.commission.to_float"),
    // Demo first — avoid opening step-up when money moves are blocked anyway.
    blockDemoMoney,
    requireStepUp,
    vasCommissionMoneyLimit,
    transferVasCommissionToFloat
);
router.post(
    "/commissions/withdrawals",
    auth,
    requireVasAccess,
    requireFeature("vas.commission.withdraw"),
    requirePermission("vas.commission.withdraw"),
    blockDemoMoney,
    requireStepUp,
    vasCommissionMoneyLimit,
    createVasCommissionWithdrawal
);
router.get(
    "/commissions/withdrawals",
    auth,
    requireVasAccess,
    requireFeature("vas.wallet.view"),
    requirePermission("vas.wallet.view"),
    listMyVasCommissionWithdrawals
);

// Platform admin wallet ops
router.get(
    "/admin/deposit-requests",
    auth,
    requireAdminDb,
    requirePermission("vas.wallet.credit"),
    listAllVasDepositRequests
);
router.post(
    "/admin/wallet/credit",
    auth,
    requireAdminDb,
    requirePermission("vas.wallet.credit"),
    creditVasWallet
);
router.post(
    "/admin/deposit-requests/:id/reject",
    auth,
    requireAdminDb,
    requirePermission("vas.wallet.credit"),
    rejectVasDepositRequest
);
router.get(
    "/admin/commission-withdrawals",
    auth,
    requireAdminDb,
    requirePermission("vas.wallet.credit"),
    listAllVasCommissionWithdrawals
);
router.post(
    "/admin/commission-withdrawals/:id/pay",
    auth,
    requireAdminDb,
    requirePermission("vas.wallet.credit"),
    payVasCommissionWithdrawal
);
router.post(
    "/admin/commission-withdrawals/:id/reject",
    auth,
    requireAdminDb,
    requirePermission("vas.wallet.credit"),
    rejectVasCommissionWithdrawal
);
router.post(
    "/admin/transactions/:id/refund",
    auth,
    requireAdminDb,
    requirePermission("vas.wallet.credit"),
    adminRefundVasTransaction
);

export default router;
