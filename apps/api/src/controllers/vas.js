import { handleResponse } from "../util/handleresponse.js";
import {
    adminRefundVasTransactionService,
    createVasCommissionWithdrawalService,
    creditVasWalletService,
    createVasDepositRequestService,
    getVasCatalogService,
    getVasCommissionSummaryService,
    getVasTransactionService,
    getVasWalletService,
    handleVasWebhookService,
    initiateVasVendService,
    inquireVasDestinationService,
    listVasBundlesService,
    listVasCommissionEarningsService,
    listVasCommissionWithdrawalsService,
    listVasDepositRequestsService,
    listVasLedgerService,
    listVasTransactionsService,
    payVasCommissionWithdrawalService,
    refreshVasTransactionStatusService,
    rejectVasCommissionWithdrawalService,
    rejectVasDepositRequestService,
    transferVasCommissionToFloatService,
} from "../models/vas.js";
import { formatEcgToken } from "../services/hubtelVasCatalog.js";

function mapTransaction(tx) {
    if (!tx) return tx;
    return {
        ...tx,
        token_formatted: tx.token ? formatEcgToken(tx.token) : null,
    };
}

export const getVasCatalog = async (req, res, next) => {
    try {
        const catalog = await getVasCatalogService(req.user?.tenant_id);
        handleResponse(res, 200, "VAS catalog.", catalog);
    } catch (error) {
        next(error);
    }
};

export const inquireVas = async (req, res, next) => {
    try {
        const result = await inquireVasDestinationService(
            req.query.service_code || req.query.serviceCode || req.body?.service_code,
            req.query.destination || req.body?.destination,
            {
                mobile: req.query.mobile || req.body?.mobile || undefined,
                tenantId: req.user?.tenant_id,
            }
        );
        handleResponse(res, 200, "VAS inquiry.", result);
    } catch (error) {
        next(error);
    }
};

export const listVasBundles = async (req, res, next) => {
    try {
        const result = await listVasBundlesService(
            req.query.service_code || req.query.serviceCode || req.body?.service_code,
            req.query.destination || req.body?.destination,
            { tenantId: req.user?.tenant_id }
        );
        handleResponse(res, 200, "VAS bundles.", result);
    } catch (error) {
        next(error);
    }
};

export const vendVas = async (req, res, next) => {
    try {
        const result = await initiateVasVendService(req.user, req.body || {});
        // Always 200: business outcome lives on transaction.status (FAILED already refunded).
        handleResponse(res, 200, result.message || "VAS vend.", {
            ...result,
            transaction: mapTransaction(result.transaction),
        });
    } catch (error) {
        next(error);
    }
};

export const listVasTransactions = async (req, res, next) => {
    try {
        const result = await listVasTransactionsService(req.user.tenant_id, req.query);
        handleResponse(res, 200, "VAS transactions.", {
            items: (result.items || []).map(mapTransaction),
            total: result.total,
            limit: result.limit,
            offset: result.offset,
        });
    } catch (error) {
        next(error);
    }
};

export const getVasTransaction = async (req, res, next) => {
    try {
        const tx = await getVasTransactionService(req.user.tenant_id, req.params.id);
        handleResponse(res, 200, "VAS transaction.", mapTransaction(tx));
    } catch (error) {
        next(error);
    }
};

export const refreshVasTransactionStatus = async (req, res, next) => {
    try {
        const result = await refreshVasTransactionStatusService(req.user.tenant_id, req.params.id);
        handleResponse(res, 200, "VAS transaction status.", {
            ...result,
            transaction: mapTransaction(result.transaction),
        });
    } catch (error) {
        next(error);
    }
};

export const getVasWallet = async (req, res, next) => {
    try {
        const wallet = await getVasWalletService(req.user.tenant_id);
        handleResponse(res, 200, "VAS wallet.", wallet);
    } catch (error) {
        next(error);
    }
};

export const listVasLedger = async (req, res, next) => {
    try {
        const result = await listVasLedgerService(req.user.tenant_id, req.query);
        handleResponse(res, 200, "VAS wallet ledger.", result);
    } catch (error) {
        next(error);
    }
};

export const createVasDepositRequest = async (req, res, next) => {
    try {
        const row = await createVasDepositRequestService(req.user, req.body || {});
        handleResponse(res, 201, "VAS deposit requested.", row);
    } catch (error) {
        next(error);
    }
};

export const listMyVasDepositRequests = async (req, res, next) => {
    try {
        const result = await listVasDepositRequestsService(req.user.tenant_id, req.query);
        handleResponse(res, 200, "VAS deposit requests.", result);
    } catch (error) {
        next(error);
    }
};

export const listAllVasDepositRequests = async (req, res, next) => {
    try {
        const result = await listVasDepositRequestsService(req.query.tenant_id || null, req.query);
        handleResponse(res, 200, "VAS deposit requests.", result);
    } catch (error) {
        next(error);
    }
};

export const creditVasWallet = async (req, res, next) => {
    try {
        const result = await creditVasWalletService(req.user, req.body || {});
        handleResponse(res, 200, "VAS wallet credited.", result);
    } catch (error) {
        next(error);
    }
};

export const rejectVasDepositRequest = async (req, res, next) => {
    try {
        const row = await rejectVasDepositRequestService(req.user, req.params.id, req.body || {});
        handleResponse(res, 200, "VAS deposit rejected.", row);
    } catch (error) {
        next(error);
    }
};

export const getVasCommissionSummary = async (req, res, next) => {
    try {
        const summary = await getVasCommissionSummaryService(req.user.tenant_id);
        handleResponse(res, 200, "VAS commission summary.", summary);
    } catch (error) {
        next(error);
    }
};

export const listVasCommissionEarnings = async (req, res, next) => {
    try {
        const result = await listVasCommissionEarningsService(req.user.tenant_id, req.query);
        handleResponse(res, 200, "VAS commission earnings.", {
            items: (result.items || []).map(mapTransaction),
            total: result.total,
            limit: result.limit,
            offset: result.offset,
        });
    } catch (error) {
        next(error);
    }
};

export const transferVasCommissionToFloat = async (req, res, next) => {
    try {
        const result = await transferVasCommissionToFloatService(req.user, req.body || {});
        handleResponse(res, 200, "Commission moved to float.", result);
    } catch (error) {
        next(error);
    }
};

export const createVasCommissionWithdrawal = async (req, res, next) => {
    try {
        const row = await createVasCommissionWithdrawalService(req.user, req.body || {});
        handleResponse(res, 201, "Commission withdrawal requested.", row);
    } catch (error) {
        next(error);
    }
};

export const listMyVasCommissionWithdrawals = async (req, res, next) => {
    try {
        const result = await listVasCommissionWithdrawalsService(req.user.tenant_id, req.query);
        handleResponse(res, 200, "VAS commission withdrawals.", result);
    } catch (error) {
        next(error);
    }
};

export const listAllVasCommissionWithdrawals = async (req, res, next) => {
    try {
        const result = await listVasCommissionWithdrawalsService(req.query.tenant_id || null, req.query);
        handleResponse(res, 200, "VAS commission withdrawals.", result);
    } catch (error) {
        next(error);
    }
};

export const payVasCommissionWithdrawal = async (req, res, next) => {
    try {
        const row = await payVasCommissionWithdrawalService(req.user, req.params.id, req.body || {});
        handleResponse(res, 200, "Commission withdrawal marked paid.", row);
    } catch (error) {
        next(error);
    }
};

export const rejectVasCommissionWithdrawal = async (req, res, next) => {
    try {
        const row = await rejectVasCommissionWithdrawalService(req.user, req.params.id, req.body || {});
        handleResponse(res, 200, "Commission withdrawal rejected.", row);
    } catch (error) {
        next(error);
    }
};

export const adminRefundVasTransaction = async (req, res, next) => {
    try {
        const result = await adminRefundVasTransactionService(req.user, req.params.id, req.body || {});
        handleResponse(res, 200, "VAS transaction refunded.", {
            ...result,
            transaction: mapTransaction(result.transaction),
        });
    } catch (error) {
        next(error);
    }
};

export const vasWebhook = async (req, res, next) => {
    try {
        const payload = req.body || {};
        const result = await handleVasWebhookService(payload);
        // Always 200 so Hubtel does not retry forever on our business rejects.
        handleResponse(res, 200, "VAS webhook processed.", result);
    } catch (error) {
        next(error);
    }
};
