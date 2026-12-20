import {
    SET_INVOICE_PREFIX,
    SET_INVOICE_NEXT,
    INCREMENT_INVOICE_NEXT,
    RAISE_INVOICE_NEXT,
    SET_INVOICE_COUNTER_TENANT,
    SET_INVOICE_REGISTER_CODE,
    SET_RECEIPT_COMPANY_NAME,
    SET_CURRENCY,
    SET_EXCHANGE_RATE,
    SET_THEME_MODE,
    SET_VALUATION_METHOD,
    SET_COMPANY_DETAILS,
    SET_SUBSCRIPTION_ACTIVE,
    SET_SUBSCRIPTION_PLAN,
    SET_SUBSCRIPTION_FEATURES,
    SET_PRINT_AGENT,
    SET_SHOW_INVOICE_AFTER_SALE,
} from '../actions/appSettings';
import {
    DEFAULT_PRINT_AGENT_HOST,
    DEFAULT_PRINT_AGENT_PORT,
    normalizePrintAgentHost,
    normalizePrintAgentKey,
    normalizePrintAgentPort,
} from '../../utils/printAgent';
import {
    DEFAULT_INVOICE_PREFIX,
    DEFAULT_INVOICE_REGISTER_CODE,
    DEFAULT_INVOICE_NEXT_NUMBER,
    normalizeInvoicePrefix,
    normalizeInvoiceRegisterCode,
    normalizeInvoiceNextNumber,
} from '../../utils/invoiceNumbering';

const CURRENCY_SYMBOLS = { GHS: 'GH₵', USD: '$', EUR: '€', GBP: '£' };
const initialState = {
    invoicePrefix: DEFAULT_INVOICE_PREFIX,
    invoiceRegisterCode: DEFAULT_INVOICE_REGISTER_CODE,
    invoiceNextNumber: DEFAULT_INVOICE_NEXT_NUMBER,
    invoiceCounterTenantId: null,
    receiptCompanyName: 'Shopynn',
    currency: 'GHS', currencySymbol: 'GH₵', exchangeRateToGHS: 1,
    themeMode: 'system', // 'light', 'dark', or 'system'
    valuationMethod: 'fifo', // 'fifo' | 'lifo' | 'weighted_average' - for COGS and stock value
    companyDetailsSet: false,
    companyName: '', companyAddress: '', companyPhone: '', companyEmail: '', companyIndustry: '',
    subscriptionActive: true, // set false after login when API says subscription inactive
    subscriptionPlan: null, // { name, id?, amount?, billingInterval?, endAt?, status? } from subscriptions/current
    subscriptionFeatures: [],
    /** LAN IP/hostname of the PC running Shopynn Print (USB thermal). */
    printAgentHost: DEFAULT_PRINT_AGENT_HOST,
    printAgentPort: DEFAULT_PRINT_AGENT_PORT,
    /** Pairing code printed by the agent; sent as X-Print-Key. */
    printAgentKey: '',
    /** 2 prints a customer copy and a shop copy. */
    printCopies: 1,
    /** Open the invoice share sheet after each sale. */
    showInvoiceAfterSale: true,
};

export default function appSettings(state = initialState, action) {
    switch (action.type) {
        case SET_INVOICE_PREFIX:
            return { ...state, invoicePrefix: normalizeInvoicePrefix(action.payload) };
        case SET_INVOICE_NEXT:
            return { ...state, invoiceNextNumber: normalizeInvoiceNextNumber(action.payload) };
        case INCREMENT_INVOICE_NEXT:
            return { ...state, invoiceNextNumber: (state.invoiceNextNumber || DEFAULT_INVOICE_NEXT_NUMBER) + 1 };
        case RAISE_INVOICE_NEXT: {
            const target = normalizeInvoiceNextNumber(action.payload);
            const current = state.invoiceNextNumber || DEFAULT_INVOICE_NEXT_NUMBER;
            return target > current ? { ...state, invoiceNextNumber: target } : state;
        }
        case SET_INVOICE_COUNTER_TENANT:
            if (!action.payload || action.payload === state.invoiceCounterTenantId) return state;
            return { ...state, invoiceCounterTenantId: action.payload, invoiceNextNumber: DEFAULT_INVOICE_NEXT_NUMBER };
        case SET_INVOICE_REGISTER_CODE:
            return {
                ...state,
                invoiceRegisterCode:
                    normalizeInvoiceRegisterCode(action.payload) || DEFAULT_INVOICE_REGISTER_CODE,
            };
        case SET_RECEIPT_COMPANY_NAME: return { ...state, receiptCompanyName: action.payload };
        case SET_CURRENCY: return { ...state, currency: action.payload, currencySymbol: CURRENCY_SYMBOLS[action.payload] || 'GH₵' };
        case SET_EXCHANGE_RATE: return { ...state, exchangeRateToGHS: Number(action.payload) || 1 };
        case SET_THEME_MODE: return { ...state, themeMode: action.payload };
        case SET_VALUATION_METHOD: return { ...state, valuationMethod: action.payload };
        case SET_COMPANY_DETAILS: return {
            ...state,
            companyDetailsSet: true,
            companyName: action.payload.companyName ?? state.companyName,
            companyAddress: action.payload.companyAddress ?? state.companyAddress,
            companyPhone: action.payload.companyPhone ?? state.companyPhone,
            companyEmail: action.payload.companyEmail ?? state.companyEmail,
            companyIndustry: action.payload.companyIndustry ?? state.companyIndustry,
            receiptCompanyName: action.payload.companyName ?? state.receiptCompanyName,
        };
        case SET_SUBSCRIPTION_ACTIVE: return { ...state, subscriptionActive: !!action.payload };
        case SET_SUBSCRIPTION_PLAN: return { ...state, subscriptionPlan: action.payload == null ? null : { ...action.payload } };
        case SET_SUBSCRIPTION_FEATURES:
            return {
                ...state,
                subscriptionFeatures: Array.isArray(action.payload)
                    ? action.payload.map((f) => String(f).trim().toLowerCase()).filter(Boolean)
                    : [],
            };
        case SET_PRINT_AGENT: {
            const next = { ...state };
            if (action.payload && Object.prototype.hasOwnProperty.call(action.payload, 'host')) {
                next.printAgentHost = normalizePrintAgentHost(action.payload.host) || DEFAULT_PRINT_AGENT_HOST;
            }
            if (action.payload && Object.prototype.hasOwnProperty.call(action.payload, 'port')) {
                next.printAgentPort = normalizePrintAgentPort(action.payload.port);
            }
            if (action.payload && Object.prototype.hasOwnProperty.call(action.payload, 'key')) {
                next.printAgentKey = normalizePrintAgentKey(action.payload.key);
            }
            if (action.payload && Object.prototype.hasOwnProperty.call(action.payload, 'copies')) {
                next.printCopies = Number(action.payload.copies) === 2 ? 2 : 1;
            }
            return next;
        }
        case SET_SHOW_INVOICE_AFTER_SALE:
            return { ...state, showInvoiceAfterSale: action.payload !== false };
        default: return state;
    }
}
