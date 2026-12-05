import { handleResponse } from "../util/handleresponse.js";
import { assertOwnStockPayload } from "../util/tenantScope.js";
import { createSaleService, getAllSalesService, getSalesByDateService, getAllSaleDetailsService, getCogsReportService, getRevenueReportService, getDailySalesSummaryService, getSalesByCustomerSummaryService, getSalesByCustomersReportService, getSalesByUserSummaryService, getSaleByIdService, getSaleByIdForTenantService, getSaleAttendantsService, getSalesSummaryService, getTopSellingProductsService, getMyMtdSalesTotalService, buildSaleInvoicePackageService, sendSaleInvoiceEmailService, recordSalePaymentService, getOutstandingArService, getNextInvoiceSeqService } from "../models/sale.js";

export const getNextInvoiceSeq = async (req, res, next) => {
    try {
        const prefix = String(req.query.prefix || "").trim();
        if (!prefix || prefix.length > 30) {
            return handleResponse(res, 400, "prefix is required (max 30 characters).", null);
        }
        const nextSeq = await getNextInvoiceSeqService(req.user.tenant_id, prefix);
        handleResponse(res, 200, "Next invoice number.", { prefix, next: nextSeq });
    } catch (error) {
        next(error);
    }
};

export const createSale = async (req, res, next) => {
    try {
        await assertOwnStockPayload(req, { ...req.body, customer_id: undefined });
        const newSale = await createSaleService(req.body);
        handleResponse(res, 201, "Sale creation success.", newSale);
    } catch (error) {
        if (error?.code === "PRICE_MISMATCH" || error?.code === "INSUFFICIENT_STOCK" || error?.status === 400) {
            return handleResponse(res, 400, error.message, {
                code: error.code || "BAD_REQUEST",
                ...(error.details || {}),
            });
        }
        if (
            error?.message?.includes("Products list cannot be empty") ||
            error?.message?.includes("tenant_id is required") ||
            error?.message?.includes("Tenant not found") ||
            error?.code === "MOMO_PAYMENT_REQUIRED" ||
            error?.code === "PAYMENT_NOT_FOUND" ||
            error?.code === "PAYMENT_NOT_SUCCESS" ||
            error?.code === "PAYMENT_ALREADY_LINKED" ||
            error?.code === "PAYMENT_FACE_MISMATCH" ||
            error?.code === "CUSTOMER_REQUIRED_FOR_CREDIT" ||
            error?.code === "CUSTOMER_NOT_FOUND" ||
            error?.code === "MOMO_PARTIAL_NOT_AT_CREATE" ||
            error?.code === "INSUFFICIENT_TENDER" ||
            error?.code === "INVALID_AMOUNT_TENDERED" ||
            error?.message?.includes("Selected customer was not found")
        ) {
            return handleResponse(res, 400, error.message, error?.code ? { code: error.code } : null);
        }
        next(error);
    }
}

export const getAllSales = async (req, res, next) => {
    try {
        const sales = await getAllSalesService(req.user,req.query);
        handleResponse(res, 200, "Sales list.", sales);
    } catch (error) {
        next(error);
    }
};

export const getSalesByDate = async (req, res, next) => {
    try {
        const sales = await getSalesByDateService(req.user, req.query);
        handleResponse(res, 200, "Sales list by date.", sales);
    } catch (error) {
        next(error);
    }
};

export const getSalesSummary = async (req, res, next) => {
    try {
        const summary = await getSalesSummaryService(req.user, req.query);
        handleResponse(res, 200, "Sales summary.", summary);
    } catch (error) {
        next(error);
    }
};

export const getRevenueReport = async (req, res, next) => {
    try {
        const report = await getRevenueReportService(req.user, req.query);
        handleResponse(res, 200, "Revenue report.", report);
    } catch (error) {
        next(error);
    }
};

export const getDailySalesSummary = async (req, res, next) => {
    try {
        const summary = await getDailySalesSummaryService(req.user, req.query);
        handleResponse(res, 200, "Daily sales summary.", summary);
    } catch (error) {
        next(error);
    }
};

export const getCogsReport = async (req, res, next) => {
    try {
        const report = await getCogsReportService(req.user, req.query);
        handleResponse(res, 200, "COGS report.", report);
    } catch (error) {
        next(error);
    }
};

export const getSalesByCustomersSummary = async (req, res, next) => {
    try {
        const summary = await getSalesByCustomerSummaryService(req.user, req.query);
        handleResponse(res, 200, "Sales by customers summary.", summary);
    } catch (error) {
        next(error);
    }
};

export const getSalesByCustomersReport = async (req, res, next) => {
    try {
        const report = await getSalesByCustomersReportService(req.user, req.query);
        handleResponse(res, 200, "Sales by customers report.", report);
    } catch (error) {
        next(error);
    }
};

export const getSalesByUserSummary = async (req, res, next) => {
    try {
        const summary = await getSalesByUserSummaryService(req.user, req.query);
        handleResponse(res, 200, "Sales by user summary.", summary);
    } catch (error) {
        next(error);
    }
};

export const getMyMtdSalesTotal = async (req, res, next) => {
    try {
        const summary = await getMyMtdSalesTotalService(req.user);
        handleResponse(res, 200, "My MTD sales total.", summary);
    } catch (error) {
        next(error);
    }
};

export const getTopSellingProducts = async (req, res, next) => {
    try {
        const products = await getTopSellingProductsService(req.user, req.query);
        handleResponse(res, 200, "Top 5 selling products.", products);
    } catch (error) {
        next(error);
    }
};

export const getSaleById = async (req, res, next) => {
    try {
        const sale = await getSaleByIdForTenantService(req.params.id, req.user.tenant_id);
        if(!sale) return handleResponse(res, 404, "Not found.")
        handleResponse(res, 200, "Sale found.", sale);
    } catch (error) {
        next(error);
    }
}

export const getSaleInvoicePdf = async (req, res, next) => {
    try {
        const pkg = await buildSaleInvoicePackageService(req.params.id, req.user.tenant_id);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${pkg.filename}"`);
        res.send(pkg.pdfBuffer);
    } catch (error) {
        next(error);
    }
};

export const sendSaleInvoice = async (req, res, next) => {
    try {
        const result = await sendSaleInvoiceEmailService(req.params.id, req.user.tenant_id, req.body || {});
        handleResponse(res, 200, "Invoice sent.", result);
    } catch (error) {
        next(error);
    }
};

export const getAllSaleDetails = async (req, res, next) => {
    try {
        const saleItems = await getAllSaleDetailsService(req.user.tenant_id);
        handleResponse(res, 200, "Sales items list.", saleItems);
    } catch (error) {
        next(error);
    }
}

export const getSaleAttendants = async (req, res, next) => {
    try {
        const tenantId = req.user?.tenant_id ?? req.body?.tenant_id;
        if (!tenantId) {
            return handleResponse(res, 400, "Tenant context required.", []);
        }
        const saleAttendants = await getSaleAttendantsService(tenantId);
        handleResponse(res, 200, "Sales attendants.", saleAttendants);
    } catch (error) {
        next(error);
    }
};

export const recordSalePayment = async (req, res, next) => {
    try {
        const result = await recordSalePaymentService(req.user, req.params.id, req.body || {});
        handleResponse(res, 200, "Payment recorded.", result);
    } catch (error) {
        if (error?.status === 404) {
            return handleResponse(res, 404, error.message, error?.code ? { code: error.code } : null);
        }
        if (error?.status === 400 || error?.code) {
            return handleResponse(res, 400, error.message, error?.code ? { code: error.code } : null);
        }
        next(error);
    }
};

export const getOutstandingAr = async (req, res, next) => {
    try {
        const result = await getOutstandingArService(req.user, req.query);
        handleResponse(res, 200, "Outstanding balances.", result);
    } catch (error) {
        next(error);
    }
};
