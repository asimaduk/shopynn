import {
    approveTenantSettlementService,
    createTenantSettlementService,
    getTenantSettlementSummaryService,
    listAdminWithdrawalRequestsService,
    listTenantSettlementsService,
    markTenantSettlementFailedService,
    markTenantSettlementPaidService,
    rejectTenantSettlementService,
    requestMerchantWithdrawalService,
    retryMerchantWithdrawalService,
} from "../models/settlement.js";
import {
    getTenantPayoutProfileService,
    upsertTenantPayoutProfileService,
} from "../models/payoutProfile.js";
import { recordAudit } from "../util/audit.js";

const lastDigits = (v) => (v ? String(v).replace(/\s+/g, "").slice(-4) : null);
import { getPayoutBankOptionsService, resolvePayoutAccountService } from "../services/paystackPayout.js";
import { handleResponse } from "../util/handleresponse.js";

export const getMySettlementSummary = async (req, res, next) => {
    try {
        const summary = await getTenantSettlementSummaryService(req.user.tenant_id);
        handleResponse(res, 200, "Settlement summary.", summary);
    } catch (error) {
        next(error);
    }
};

export const getMySettlements = async (req, res, next) => {
    try {
        const rows = await listTenantSettlementsService(req.user.tenant_id, {
            limit: req.query?.limit,
        });
        handleResponse(res, 200, "Settlement history.", rows);
    } catch (error) {
        next(error);
    }
};

export const getPayoutBankOptions = async (req, res, next) => {
    try {
        const type = req.query?.type === "mobile_money" ? "mobile_money" : "ghipss";
        const banks = await getPayoutBankOptionsService(type);
        handleResponse(res, 200, "Payout banks.", banks);
    } catch (error) {
        next(error);
    }
};

export const resolvePayoutAccount = async (req, res, next) => {
    try {
        const resolved = await resolvePayoutAccountService({
            account_number: req.query?.account_number || req.body?.account_number,
            bank_code: req.query?.bank_code || req.body?.bank_code,
        });
        handleResponse(res, 200, "Account resolved.", resolved);
    } catch (error) {
        if (
            error.message?.includes("valid bank account") ||
            error.message?.includes("Select a bank") ||
            error.message?.includes("Could not resolve") ||
            error.message?.includes("Paystack")
        ) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
};

export const getMyPayoutProfile = async (req, res, next) => {
    try {
        const profile = await getTenantPayoutProfileService(req.user.tenant_id);
        handleResponse(res, 200, "Payout profile.", profile);
    } catch (error) {
        next(error);
    }
};

export const updateMyPayoutProfile = async (req, res, next) => {
    try {
        const profile = await upsertTenantPayoutProfileService(req.user, req.user.tenant_id, req.body || {});
        handleResponse(res, 200, "Payout profile saved.", profile);
        const body = req.body || {};
        await recordAudit(req, "PAYOUT_PROFILE_UPDATE", "payout_profile", profile?.id, {
            payout_method: body.payout_method ?? null,
            account_ending: lastDigits(body.momo_number || body.bank_account_number),
        });
    } catch (error) {
        if (error.isPayoutValidation) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
};

export const requestMyWithdrawal = async (req, res, next) => {
    try {
        const created = await requestMerchantWithdrawalService(req.user, req.user.tenant_id, req.body || {});
        handleResponse(res, 201, "Withdrawal requested.", created);
        await recordAudit(req, "WITHDRAWAL_REQUEST", "settlement", created?.id, { amount: created?.amount ?? req.body?.amount ?? null });
    } catch (error) {
        if (
            error.isPayoutValidation ||
            error.message?.includes("greater than zero") ||
            error.message?.includes("exceeds available balance") ||
            error.message?.includes("payout details") ||
            error.message?.includes("Minimum withdrawal") ||
            error.message?.includes("Maximum withdrawal") ||
            error.message?.includes("Paystack") ||
            error.message?.includes("Unsupported mobile money") ||
            error.message?.includes("Could not match bank") ||
            error.message?.includes("withdrawal in progress")
        ) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
};

export const retryMyWithdrawal = async (req, res, next) => {
    try {
        const updated = await retryMerchantWithdrawalService(
            req.user,
            req.user.tenant_id,
            req.params.id
        );
        handleResponse(res, 200, "Withdrawal re-queued for ops review.", updated);
        await recordAudit(req, "WITHDRAWAL_RETRY", "settlement", req.params.id, { amount: updated?.amount ?? null });
    } catch (error) {
        if (
            error.status === 409 ||
            error.isPayoutValidation ||
            error.message?.includes("not found") ||
            error.message?.includes("cannot be retried") ||
            error.message?.includes("Only failed") ||
            error.message?.includes("exceeds available balance") ||
            error.message?.includes("Minimum withdrawal") ||
            error.message?.includes("Maximum withdrawal") ||
            error.message?.includes("withdrawal in progress") ||
            error.message?.includes("not enabled") ||
            error.message?.includes("Paystack") ||
            error.message?.includes("payout details")
        ) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
};

export const getAdminTenantSettlementSummary = async (req, res, next) => {
    try {
        const summary = await getTenantSettlementSummaryService(req.params.tenantId);
        handleResponse(res, 200, "Settlement summary.", summary);
    } catch (error) {
        next(error);
    }
};

export const getAdminTenantSettlements = async (req, res, next) => {
    try {
        const rows = await listTenantSettlementsService(req.params.tenantId, {
            limit: req.query?.limit,
        });
        handleResponse(res, 200, "Settlement history.", rows);
    } catch (error) {
        next(error);
    }
};

export const listAdminWithdrawalRequests = async (req, res, next) => {
    try {
        const rows = await listAdminWithdrawalRequestsService({
            status: req.query?.status,
            limit: req.query?.limit,
        });
        handleResponse(res, 200, "Withdrawal requests.", rows);
    } catch (error) {
        next(error);
    }
};

export const createAdminTenantSettlement = async (req, res, next) => {
    try {
        const created = await createTenantSettlementService(req.user, req.params.tenantId, req.body || {});
        handleResponse(res, 201, "Settlement created.", created);
    } catch (error) {
        if (
            error.message?.includes("greater than zero") ||
            error.message?.includes("exceeds available balance") ||
            error.message?.includes("No available balance") ||
            error.message?.includes("Minimum withdrawal") ||
            error.message?.includes("Maximum withdrawal")
        ) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
};

export const approveAdminSettlement = async (req, res, next) => {
    try {
        const updated = await approveTenantSettlementService(req.user, req.params.id);
        if (!updated) return handleResponse(res, 404, "Settlement not found.");
        handleResponse(res, 200, "Withdrawal approved.", updated);
        await recordAudit(req, "WITHDRAWAL_APPROVE", "settlement", req.params.id, { amount: updated.amount ?? null }, updated.tenant_id);
    } catch (error) {
        if (
            error.status === 409 ||
            error.message?.includes("already marked") ||
            error.message?.includes("cannot be approved") ||
            error.message?.includes("Rejected") ||
            error.message?.includes("Only requested") ||
            error.message?.includes("exceeds available balance") ||
            error.message?.includes("Minimum withdrawal") ||
            error.message?.includes("Maximum withdrawal") ||
            error.message?.includes("Missing payout") ||
            error.message?.includes("Paystack") ||
            error.message?.includes("not configured")
        ) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
};

export const rejectAdminSettlement = async (req, res, next) => {
    try {
        const updated = await rejectTenantSettlementService(req.user, req.params.id, req.body || {});
        if (!updated) return handleResponse(res, 404, "Settlement not found.");
        handleResponse(res, 200, "Withdrawal rejected.", updated);
        await recordAudit(req, "WITHDRAWAL_REJECT", "settlement", req.params.id, { amount: updated.amount ?? null }, updated.tenant_id);
    } catch (error) {
        if (
            error.status === 409 ||
            error.message?.includes("cannot be rejected") ||
            error.message?.includes("already rejected") ||
            error.message?.includes("Paid settlements")
        ) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
};

export const markAdminSettlementPaid = async (req, res, next) => {
    try {
        const updated = await markTenantSettlementPaidService(req.user, req.params.id, req.body || {});
        if (!updated) return handleResponse(res, 404, "Settlement not found.");
        handleResponse(res, 200, "Settlement marked paid.", updated);
        await recordAudit(req, "WITHDRAWAL_PAID", "settlement", req.params.id, { amount: updated.amount ?? null }, updated.tenant_id);
    } catch (error) {
        if (
            error.status === 409 ||
            error.message?.includes("already marked") ||
            error.message?.includes("cannot be marked paid") ||
            error.message?.includes("Cancelled settlements") ||
            error.message?.includes("still processing") ||
            error.message?.includes("Approve the withdrawal")
        ) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
};

export const markAdminSettlementFailed = async (req, res, next) => {
    try {
        const updated = await markTenantSettlementFailedService(req.user, req.params.id, req.body || {});
        if (!updated) return handleResponse(res, 404, "Settlement not found.");
        handleResponse(res, 200, "Settlement marked failed.", updated);
        await recordAudit(
            req,
            "WITHDRAWAL_MARK_FAILED",
            "settlement",
            req.params.id,
            { amount: updated.amount ?? null },
            updated.tenant_id
        );
    } catch (error) {
        if (
            error.status === 409 ||
            error.message?.includes("Only processing")
        ) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
};
