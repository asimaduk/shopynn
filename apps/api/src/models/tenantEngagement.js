import pool from "../config/db.js";
import { v4 as uuidv4 } from "uuid";

/** Structured reasons for "why inactive / why left" ops calls. */
export const ENGAGEMENT_REASON_TAGS = [
    { id: "price", label: "Price / affordability" },
    { id: "competitor", label: "Switched to competitor" },
    { id: "too_hard", label: "Too hard to use" },
    { id: "no_time", label: "No time / not a priority" },
    { id: "setup_friction", label: "Setup / onboarding friction" },
    { id: "no_need", label: "No longer needed" },
    { id: "technical", label: "Technical issue / bug" },
    { id: "payment", label: "Payment / billing issue" },
    { id: "unreachable", label: "Could not reach" },
    { id: "will_return", label: "Said they will return" },
    { id: "other", label: "Other" },
];

const REASON_IDS = new Set(ENGAGEMENT_REASON_TAGS.map((t) => t.id));

export const ENGAGEMENT_SEGMENTS = [
    {
        id: "quiet",
        label: "Went quiet",
        description: "Had sales before, none in the last N days, plan still active.",
    },
    {
        id: "never_activated",
        label: "Never activated",
        description: "Signed up but no first sale yet.",
    },
    {
        id: "expired_recent",
        label: "Recently expired",
        description: "Subscription expired in the last N days.",
    },
    {
        id: "expiring_soon",
        label: "Expiring soon",
        description: "Active plan ending within N days.",
    },
    {
        id: "cold_login",
        label: "Cold login",
        description: "No staff login in the last N days (any plan status).",
    },
];

function toInt(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function demoExcludeSql(alias = "t") {
    // Avoid ::boolean cast — empty-string jsonb values throw on some DBs.
    return `AND COALESCE(${alias}.settings->>'demo', 'false') <> 'true'`;
}

/** Shared activity projections for directory / inactive queues. */
export const TENANT_ACTIVITY_SELECT = `
    (
        SELECT MAX(s.created_at)
        FROM sales s
        WHERE s.tenant_id = t.id
    ) AS last_sale_at,
    (
        SELECT COUNT(*)::int
        FROM sales s
        WHERE s.tenant_id = t.id
    ) AS sale_count,
    (
        SELECT MAX(u.last_login)
        FROM users u
        WHERE u.tenant_id = t.id
          AND COALESCE(u.deleted, false) = false
          AND COALESCE(u.is_active, true) = true
    ) AS last_login_at,
    NULL::timestamp AS last_seen_at,
    (
        SELECT u.email
        FROM users u
        WHERE u.tenant_id = t.id
          AND COALESCE(u.deleted, false) = false
          AND COALESCE(u.is_active, true) = true
        ORDER BY u.created_at ASC NULLS LAST
        LIMIT 1
    ) AS owner_email,
    (
        SELECT u.phone
        FROM users u
        WHERE u.tenant_id = t.id
          AND COALESCE(u.deleted, false) = false
          AND COALESCE(u.is_active, true) = true
        ORDER BY u.created_at ASC NULLS LAST
        LIMIT 1
    ) AS owner_phone,
    (
        SELECT TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, '')))
        FROM users u
        WHERE u.tenant_id = t.id
          AND COALESCE(u.deleted, false) = false
          AND COALESCE(u.is_active, true) = true
        ORDER BY u.created_at ASC NULLS LAST
        LIMIT 1
    ) AS owner_name,
    (
        SELECT n.reason_tag
        FROM tenant_engagement_notes n
        WHERE n.tenant_id = t.id
        ORDER BY n.contacted_at DESC, n.created_at DESC
        LIMIT 1
    ) AS latest_reason_tag,
    (
        SELECT n.contacted_at
        FROM tenant_engagement_notes n
        WHERE n.tenant_id = t.id
        ORDER BY n.contacted_at DESC, n.created_at DESC
        LIMIT 1
    ) AS latest_contacted_at
`;

function classifyActivity(row, { quietDays, coldLoginDays, expiringDays, expiredRecentDays }) {
    const saleCount = Number(row.sale_count || 0);
    const lastSaleAt = row.last_sale_at ? new Date(row.last_sale_at) : null;
    const lastLoginAt = row.last_login_at ? new Date(row.last_login_at) : null;
    const lastSeenAt = row.last_seen_at ? new Date(row.last_seen_at) : null;
    const lastActivityAt =
        [lastSaleAt, lastLoginAt, lastSeenAt].filter(Boolean).sort((a, b) => b - a)[0] || null;
    const subStatus = String(row.subscription_status || "").toLowerCase();
    const endAt = row.subscription_end_at ? new Date(row.subscription_end_at) : null;
    const now = Date.now();
    const quietMs = quietDays * 24 * 60 * 60 * 1000;
    const coldMs = coldLoginDays * 24 * 60 * 60 * 1000;
    const expiringMs = expiringDays * 24 * 60 * 60 * 1000;
    const expiredRecentMs = expiredRecentDays * 24 * 60 * 60 * 1000;

    const segments = [];
    if (saleCount === 0) segments.push("never_activated");
    if (
        saleCount > 0 &&
        lastSaleAt &&
        now - lastSaleAt.getTime() >= quietMs &&
        subStatus.includes("active") &&
        !subStatus.includes("inact")
    ) {
        segments.push("quiet");
    }
    if (
        endAt &&
        subStatus.includes("active") &&
        !subStatus.includes("inact") &&
        endAt.getTime() > now &&
        endAt.getTime() - now <= expiringMs
    ) {
        segments.push("expiring_soon");
    }
    if (
        endAt &&
        (subStatus.includes("expir") || endAt.getTime() <= now) &&
        now - endAt.getTime() <= expiredRecentMs &&
        now - endAt.getTime() >= 0
    ) {
        segments.push("expired_recent");
    }
    const loginAnchor = lastSeenAt || lastLoginAt;
    if (!loginAnchor || now - loginAnchor.getTime() >= coldMs) {
        segments.push("cold_login");
    }

    return {
        ...row,
        has_first_sale: saleCount > 0,
        last_activity_at: lastActivityAt,
        activity_segments: segments,
        primary_segment: segments[0] || null,
    };
}

/**
 * Inactive / at-risk shops queue for ops.
 * @param {{ segment?: string, quietDays?: number, coldLoginDays?: number, expiringDays?: number, expiredRecentDays?: number, q?: string, limit?: number }} opts
 */
export const listInactiveTenantsService = async (opts = {}) => {
    const quietDays = toInt(opts.quietDays ?? opts.quiet_days, 14);
    const coldLoginDays = toInt(opts.coldLoginDays ?? opts.cold_login_days, 14);
    const expiringDays = toInt(opts.expiringDays ?? opts.expiring_days, 3);
    const expiredRecentDays = toInt(opts.expiredRecentDays ?? opts.expired_recent_days, 14);
    const segment = String(opts.segment || "all").toLowerCase();
    const limit = Math.min(Math.max(toInt(opts.limit, 200), 1), 500);
    const params = [];
    const conditions = ["1=1", demoExcludeSql("t").replace(/^AND /, "")];

    if (opts.q && String(opts.q).trim()) {
        params.push(`%${String(opts.q).trim()}%`);
        conditions.push(
            `(t.name ILIKE $${params.length} OR t.organization ILIKE $${params.length} OR t.email ILIKE $${params.length} OR t.phone ILIKE $${params.length})`
        );
    }

    const where = conditions.join(" AND ");
    const res = await pool.query(
        `SELECT
            t.id,
            t.name,
            t.organization,
            t.phone,
            t.email,
            t.created_at,
            t.subscription_id,
            s.name AS subscription_name,
            s.status AS subscription_status,
            s.end_at AS subscription_end_at,
            ${TENANT_ACTIVITY_SELECT}
         FROM tenants t
         LEFT JOIN subscriptions s ON s.id = t.subscription_id
         WHERE ${where}
         ORDER BY t.created_at DESC
         LIMIT ${limit}`,
        params
    );

    const thresholds = { quietDays, coldLoginDays, expiringDays, expiredRecentDays };
    const classified = res.rows.map((row) => classifyActivity(row, thresholds));
    const atRisk = classified.filter((row) => row.activity_segments.length > 0);

    const counts = {
        all: atRisk.length,
        quiet: 0,
        never_activated: 0,
        expired_recent: 0,
        expiring_soon: 0,
        cold_login: 0,
    };
    for (const row of atRisk) {
        for (const s of row.activity_segments) {
            if (counts[s] != null) counts[s] += 1;
        }
    }

    let rows =
        segment && segment !== "all"
            ? atRisk.filter((row) => row.activity_segments.includes(segment))
            : atRisk;

    // Prefer shops that look most urgent: expired/expiring, then quiet, then never activated
    const rank = (row) => {
        const segs = row.activity_segments;
        if (segs.includes("expired_recent")) return 0;
        if (segs.includes("expiring_soon")) return 1;
        if (segs.includes("quiet")) return 2;
        if (segs.includes("never_activated")) return 3;
        if (segs.includes("cold_login")) return 4;
        return 9;
    };
    rows.sort((a, b) => {
        const d = rank(a) - rank(b);
        if (d !== 0) return d;
        const aTime = a.last_activity_at ? new Date(a.last_activity_at).getTime() : 0;
        const bTime = b.last_activity_at ? new Date(b.last_activity_at).getTime() : 0;
        return aTime - bTime;
    });

    return {
        thresholds: {
            quiet_days: quietDays,
            cold_login_days: coldLoginDays,
            expiring_days: expiringDays,
            expired_recent_days: expiredRecentDays,
        },
        segments: ENGAGEMENT_SEGMENTS,
        reason_tags: ENGAGEMENT_REASON_TAGS,
        counts,
        tenants: rows,
    };
};

export const listTenantEngagementNotesService = async (tenantId, { limit = 50 } = {}) => {
    const cap = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const res = await pool.query(
        `SELECT n.*,
                u.first_name AS created_by_first_name,
                u.last_name AS created_by_last_name
         FROM tenant_engagement_notes n
         LEFT JOIN users u ON u.id = n.created_by
         WHERE n.tenant_id = $1
         ORDER BY n.contacted_at DESC, n.created_at DESC
         LIMIT $2`,
        [tenantId, cap]
    );
    return res.rows;
};

export const createTenantEngagementNoteService = async (user, tenantId, body = {}) => {
    const tenant = await pool.query(`SELECT id FROM tenants WHERE id = $1`, [tenantId]);
    if (!tenant.rows[0]) {
        const err = new Error("Shop not found.");
        err.status = 404;
        throw err;
    }

    const reasonTag = String(body.reason_tag || body.reasonTag || "")
        .trim()
        .toLowerCase();
    if (!REASON_IDS.has(reasonTag)) {
        throw new Error(
            `reason_tag must be one of: ${ENGAGEMENT_REASON_TAGS.map((t) => t.id).join(", ")}`
        );
    }
    const note = body.note != null ? String(body.note).trim().slice(0, 2000) : "";
    const contactChannel = body.contact_channel != null || body.contactChannel != null
        ? String(body.contact_channel || body.contactChannel)
              .trim()
              .toLowerCase()
              .slice(0, 40)
        : null;
    const contactedAt = body.contacted_at || body.contactedAt
        ? new Date(body.contacted_at || body.contactedAt)
        : new Date();
    if (Number.isNaN(contactedAt.getTime())) {
        throw new Error("contacted_at must be a valid date.");
    }

    const res = await pool.query(
        `INSERT INTO tenant_engagement_notes (
            id, tenant_id, reason_tag, note, contact_channel, contacted_at, created_by, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, now(), now())
         RETURNING *`,
        [
            uuidv4(),
            tenantId,
            reasonTag,
            note || null,
            contactChannel || null,
            contactedAt,
            user?.id || null,
        ]
    );
    return res.rows[0];
};

/**
 * Owner-facing staff users for a tenant (for segmented broadcast).
 */
export async function getTenantStaffRecipients(tenantIds) {
    if (!tenantIds?.length) return [];
    const res = await pool.query(
        `SELECT DISTINCT ON (u.id)
            u.id, u.email, u.phone, u.fcm_token, u.tenant_id, u.first_name, u.last_name
         FROM users u
         WHERE u.tenant_id = ANY($1::varchar[])
           AND COALESCE(u.deleted, false) = false
           AND COALESCE(u.is_active, true) = true
         ORDER BY u.id, u.created_at ASC NULLS LAST`,
        [tenantIds]
    );
    return res.rows;
}

/**
 * Resolve tenant ids for a broadcast engagement audience.
 */
export async function resolveEngagementAudienceTenantIds(audience) {
    const map = {
        inactive_quiet: "quiet",
        inactive_never_activated: "never_activated",
        inactive_expired_recent: "expired_recent",
        inactive_expiring_soon: "expiring_soon",
        inactive_cold_login: "cold_login",
        inactive_all: "all",
    };
    const segment = map[audience];
    if (!segment) return null;
    const { tenants } = await listInactiveTenantsService({ segment, limit: 500 });
    return tenants.map((t) => t.id);
}

export async function recordLifecycleMessageService({
    tenantId,
    messageType,
    referenceKey,
    channel = "email",
    sentTo = null,
    meta = null,
}) {
    const res = await pool.query(
        `INSERT INTO tenant_lifecycle_messages (
            id, tenant_id, message_type, reference_key, channel, sent_to, sent_at, meta
         ) VALUES ($1, $2, $3, $4, $5, $6, now(), $7::jsonb)
         ON CONFLICT (tenant_id, message_type, reference_key) DO NOTHING
         RETURNING *`,
        [
            uuidv4(),
            tenantId,
            messageType,
            referenceKey,
            channel,
            sentTo,
            meta ? JSON.stringify(meta) : null,
        ]
    );
    return res.rows[0] || null;
}

/** Active subscriptions ending within `withinDays` that have not received this nudge for that end_at. */
export async function listSubscriptionsNeedingExpiryNudgeService({ withinDays = 3 } = {}) {
    const days = toInt(withinDays, 3);
    const res = await pool.query(
        `SELECT
            t.id AS tenant_id,
            t.name AS tenant_name,
            s.id AS subscription_id,
            s.name AS subscription_name,
            s.end_at,
            u.id AS owner_user_id,
            u.email AS owner_email,
            u.first_name AS owner_first_name,
            u.phone AS owner_phone
         FROM tenants t
         INNER JOIN subscriptions s ON s.id = t.subscription_id
         LEFT JOIN LATERAL (
            SELECT u2.id, u2.email, u2.first_name, u2.phone
            FROM users u2
            WHERE u2.tenant_id = t.id
              AND COALESCE(u2.deleted, false) = false
              AND COALESCE(u2.is_active, true) = true
            ORDER BY u2.created_at ASC NULLS LAST
            LIMIT 1
         ) u ON true
         WHERE COALESCE(t.settings->>'demo', 'false') <> 'true'
           AND lower(coalesce(s.status, '')) = 'active'
           AND s.end_at IS NOT NULL
           AND s.end_at > now()
           AND s.end_at <= now() + ($1::text || ' days')::interval
           AND NOT EXISTS (
                SELECT 1 FROM tenant_lifecycle_messages m
                WHERE m.tenant_id = t.id
                  AND m.message_type = 'subscription_expiry_nudge'
                  AND m.reference_key = s.id::text || ':' || to_char((s.end_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD')
           )
         ORDER BY s.end_at ASC`,
        [String(days)]
    );
    return res.rows;
}
