/**
 * Hubtel Commission Services catalog (ServiceIDs from Hubtel developer docs).
 * commissionRate is the shop's expected share used for net wallet debit before callback;
 * success responses may override commission_amount from Meta.Commission.
 */

export const VAS_CATEGORIES = [
    { code: "airtime", label: "Airtime" },
    { code: "data", label: "Data" },
    { code: "ecg", label: "ECG" },
    { code: "tv", label: "TV" },
    { code: "water", label: "Water" },
    { code: "broadband", label: "Broadband" },
];

/** @type {Record<string, {
 *   code: string,
 *   serviceId: string,
 *   label: string,
 *   category: string,
 *   destinationLabel: string,
 *   needsInquiry: boolean,
 *   needsBundles: boolean,
 *   inquiryRequiresMobile?: boolean,
 *   inquiryPicksAccount?: boolean,
 *   vendUsesInquiryBundle?: boolean,
 *   vendDestinationIsMobile?: boolean,
 *   destinationIsPhone?: boolean,
 *   commissionRate: number,
 * }>} */
export const VAS_SERVICES = {
    MTN_AIRTIME: {
        code: "MTN_AIRTIME",
        serviceId: "fdd76c884e614b1c8f669a3207b09a98",
        label: "MTN Airtime",
        category: "airtime",
        destinationLabel: "Phone number",
        needsInquiry: false,
        needsBundles: false,
        destinationIsPhone: true,
        commissionRate: 0.055,
    },
    TELECEL_AIRTIME: {
        code: "TELECEL_AIRTIME",
        serviceId: "f4be83ad74c742e185224fdae1304800",
        label: "Telecel Airtime",
        category: "airtime",
        destinationLabel: "Phone number",
        needsInquiry: false,
        needsBundles: false,
        destinationIsPhone: true,
        commissionRate: 0.055,
    },
    AT_AIRTIME: {
        code: "AT_AIRTIME",
        serviceId: "dae2142eb5a14c298eace60240c09e4b",
        label: "AirtelTigo Airtime",
        category: "airtime",
        destinationLabel: "Phone number",
        needsInquiry: false,
        needsBundles: false,
        destinationIsPhone: true,
        commissionRate: 0.055,
    },
    MTN_DATA: {
        code: "MTN_DATA",
        serviceId: "b230733cd56b4a0fad820e39f66bc27c",
        label: "MTN Data",
        category: "data",
        destinationLabel: "Phone number",
        needsInquiry: false,
        needsBundles: true,
        destinationIsPhone: true,
        commissionRate: 0.055,
    },
    TELECEL_DATA: {
        code: "TELECEL_DATA",
        serviceId: "fa27127ba039455da04a2ac8a1613e00",
        label: "Telecel Data",
        category: "data",
        destinationLabel: "Phone number",
        needsInquiry: false,
        needsBundles: true,
        destinationIsPhone: true,
        commissionRate: 0.055,
    },
    AT_DATA: {
        code: "AT_DATA",
        serviceId: "06abd92da459428496967612463575ca",
        label: "AirtelTigo Data",
        category: "data",
        destinationLabel: "Phone number",
        needsInquiry: false,
        needsBundles: true,
        destinationIsPhone: true,
        commissionRate: 0.055,
    },
    ECG: {
        code: "ECG",
        serviceId: "e6d6bac062b5499cb1ece1ac3d742a84",
        label: "ECG Prepaid & PostPaid",
        category: "ecg",
        destinationLabel: "Phone linked to meter",
        needsInquiry: true,
        needsBundles: false,
        inquiryPicksAccount: true,
        vendUsesInquiryBundle: true,
        destinationIsPhone: true,
        commissionRate: 0.019,
    },
    TELECEL_BROADBAND: {
        code: "TELECEL_BROADBAND",
        serviceId: "b9a1aa246ba748f9ba01ca4cdbb3d1d3",
        label: "Telecel Broadband",
        category: "broadband",
        destinationLabel: "Landline / account number",
        needsInquiry: true,
        needsBundles: false,
        commissionRate: 0.03,
    },
    DSTV: {
        code: "DSTV",
        serviceId: "297a96656b5846ad8b00d5d41b256ea7",
        label: "DSTV",
        category: "tv",
        destinationLabel: "Smartcard / account number",
        needsInquiry: true,
        needsBundles: false,
        commissionRate: 0.02,
    },
    GOTV: {
        code: "GOTV",
        serviceId: "e6ceac7f3880435cb30b048e9617eb41",
        label: "GOtv",
        category: "tv",
        destinationLabel: "Smartcard / account number",
        needsInquiry: true,
        needsBundles: false,
        commissionRate: 0.02,
    },
    TELECEL_POSTPAID: {
        code: "TELECEL_POSTPAID",
        serviceId: "a3ab78c84c6b4976b78a6f393e247a72",
        label: "Telecel Postpaid Bills",
        category: "broadband",
        destinationLabel: "Account number",
        needsInquiry: true,
        needsBundles: false,
        commissionRate: 0.02,
    },
    GHANA_WATER: {
        code: "GHANA_WATER",
        // Hubtel docs: 6c1e8a82d2e84feeb8bfd6be2790d71d
        serviceId: "6c1e8a82d2e84feeb8bfd6be2790d71d",
        label: "Ghana Water",
        category: "water",
        destinationLabel: "Meter / account number",
        needsInquiry: true,
        needsBundles: false,
        inquiryRequiresMobile: true,
        vendUsesInquiryBundle: true,
        vendDestinationIsMobile: true,
        commissionRate: 0.02,
    },
    STARTIMES: {
        code: "STARTIMES",
        serviceId: "6598652d34ea4112949c93c079c501ce",
        label: "StarTimes TV",
        category: "tv",
        destinationLabel: "Smartcard / account number",
        needsInquiry: true,
        needsBundles: false,
        commissionRate: 0.02,
    },
};

export function getVasService(code) {
    const key = String(code || "").trim().toUpperCase();
    return VAS_SERVICES[key] || null;
}

export function listVasCatalog() {
    return {
        categories: VAS_CATEGORIES,
        services: Object.values(VAS_SERVICES).map((s) => ({
            code: s.code,
            label: s.label,
            category: s.category,
            destinationLabel: s.destinationLabel,
            needsInquiry: s.needsInquiry,
            needsBundles: s.needsBundles,
            inquiryRequiresMobile: Boolean(s.inquiryRequiresMobile),
            inquiryPicksAccount: Boolean(s.inquiryPicksAccount),
            vendUsesInquiryBundle: Boolean(s.vendUsesInquiryBundle),
            vendDestinationIsMobile: Boolean(s.vendDestinationIsMobile),
            destinationIsPhone: Boolean(s.destinationIsPhone),
        })),
    };
}

export function formatEcgToken(token) {
    const digits = String(token || "").replace(/\D/g, "");
    if (!digits) return "";
    return digits.match(/.{1,4}/g)?.join("-") || digits;
}
