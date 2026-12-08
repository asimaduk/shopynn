import pool from "../config/db.js";

export const DEFAULT_TENANT_TAX_SETTINGS = {
    enabled: false,
    prices_include_tax: true,
    vat_rate: 15,
    nhil_rate: 2.5,
    getfund_rate: 2.5,
};

function normalizeRow(row) {
    if (!row) return { ...DEFAULT_TENANT_TAX_SETTINGS };
    return {
        enabled: row.enabled === true,
        prices_include_tax: row.prices_include_tax !== false,
        vat_rate: Number(row.vat_rate ?? DEFAULT_TENANT_TAX_SETTINGS.vat_rate),
        nhil_rate: Number(row.nhil_rate ?? DEFAULT_TENANT_TAX_SETTINGS.nhil_rate),
        getfund_rate: Number(row.getfund_rate ?? DEFAULT_TENANT_TAX_SETTINGS.getfund_rate),
        updated_at: row.updated_at ?? null,
    };
}

function parseRate(value, fallback, fieldName) {
    if (value === undefined || value === null || value === "") return fallback;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
        const err = new Error(`${fieldName} must be between 0 and 100.`);
        err.status = 400;
        throw err;
    }
    return n;
}

export const getTenantTaxSettingsService = async (tenantId) => {
    const result = await pool.query(
        `SELECT tenant_id, enabled, prices_include_tax, vat_rate, nhil_rate, getfund_rate, updated_at
         FROM tenant_tax_settings
         WHERE tenant_id = $1`,
        [tenantId]
    );
    if (!result.rowCount) return { tenant_id: tenantId, ...DEFAULT_TENANT_TAX_SETTINGS };
    return { tenant_id: tenantId, ...normalizeRow(result.rows[0]) };
};

/** Used inside sale transaction — same shape as getTenantTaxSettingsService. */
export async function loadTenantTaxSettingsForSale(client, tenantId) {
    const result = await client.query(
        `SELECT enabled, prices_include_tax, vat_rate, nhil_rate, getfund_rate
         FROM tenant_tax_settings
         WHERE tenant_id = $1`,
        [tenantId]
    );
    if (!result.rowCount) return { ...DEFAULT_TENANT_TAX_SETTINGS };
    return normalizeRow(result.rows[0]);
}

export const upsertTenantTaxSettingsService = async (tenantId, payload = {}) => {
    const current = await getTenantTaxSettingsService(tenantId);
    const next = {
        enabled: payload.enabled !== undefined ? Boolean(payload.enabled) : current.enabled,
        prices_include_tax:
            payload.prices_include_tax !== undefined
                ? Boolean(payload.prices_include_tax)
                : current.prices_include_tax,
        vat_rate: parseRate(payload.vat_rate, current.vat_rate, "vat_rate"),
        nhil_rate: parseRate(payload.nhil_rate, current.nhil_rate, "nhil_rate"),
        getfund_rate: parseRate(payload.getfund_rate, current.getfund_rate, "getfund_rate"),
    };

    const result = await pool.query(
        `INSERT INTO tenant_tax_settings (
            tenant_id, enabled, prices_include_tax, vat_rate, nhil_rate, getfund_rate, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (tenant_id) DO UPDATE SET
            enabled = EXCLUDED.enabled,
            prices_include_tax = EXCLUDED.prices_include_tax,
            vat_rate = EXCLUDED.vat_rate,
            nhil_rate = EXCLUDED.nhil_rate,
            getfund_rate = EXCLUDED.getfund_rate,
            updated_at = now()
         RETURNING tenant_id, enabled, prices_include_tax, vat_rate, nhil_rate, getfund_rate, updated_at`,
        [tenantId, next.enabled, next.prices_include_tax, next.vat_rate, next.nhil_rate, next.getfund_rate]
    );
    return normalizeRow({ tenant_id: tenantId, ...result.rows[0] });
};