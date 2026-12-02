import pool from "../config/db.js";
import { v4 as uuidv4 } from "uuid";

/** Client + admin upload targets (exact pixels; UI allows ±2px). */
export const ANNOUNCEMENT_IMAGE_SPECS = {
    web: { width: 1200, height: 480, label: "1200 × 480 px", aspect: "2.5:1" },
    // Primary portrait hero (~4:5) plus 4:3 and 16:9 alternatives for mobile promos.
    mobile: {
        width: 1200,
        height: 1500,
        label: "1200 × 1500 px",
        aspect: "4:5",
        alternatives: [
            { width: 1200, height: 900, label: "1200 × 900 px", aspect: "4:3" },
            { width: 1200, height: 675, label: "1200 × 675 px", aspect: "16:9" },
        ],
    },
};

const SEVERITIES = new Set(["info", "critical"]);
const STATUSES = new Set(["draft", "published", "archived"]);

const trimOrNull = (v, max = 2000) => {
    if (v === undefined || v === null) return null;
    const s = String(v).trim();
    if (!s) return null;
    return s.slice(0, max);
};

const assertSeverity = (raw) => {
    const s = String(raw || "info").trim().toLowerCase();
    if (!SEVERITIES.has(s)) {
        throw Object.assign(new Error("severity must be info or critical."), { status: 400 });
    }
    return s;
};

const assertStatus = (raw) => {
    const s = String(raw || "draft").trim().toLowerCase();
    if (!STATUSES.has(s)) {
        throw Object.assign(new Error("status must be draft, published, or archived."), { status: 400 });
    }
    return s;
};

const parseDate = (raw, field) => {
    if (raw === undefined || raw === null || raw === "") return null;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) {
        throw Object.assign(new Error(`${field} is not a valid date.`), { status: 400 });
    }
    return d.toISOString();
};

const mapRow = (row) => {
    if (!row) return null;
    return {
        ...row,
        image_specs: ANNOUNCEMENT_IMAGE_SPECS,
    };
};

export const listPlatformAnnouncementsService = async ({ status } = {}) => {
    const params = [];
    let where = "";
    if (status) {
        params.push(assertStatus(status));
        where = `WHERE status = $1`;
    }
    const { rows } = await pool.query(
        `SELECT *
         FROM platform_announcements
         ${where}
         ORDER BY
            CASE status WHEN 'published' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END,
            COALESCE(published_at, created_at) DESC`,
        params
    );
    return rows.map(mapRow);
};

export const getPlatformAnnouncementService = async (id) => {
    const { rows } = await pool.query(`SELECT * FROM platform_announcements WHERE id = $1`, [id]);
    if (!rows[0]) {
        throw Object.assign(new Error("Announcement not found."), { status: 404 });
    }
    return mapRow(rows[0]);
};

/**
 * Active announcements for all signed-in shop users (within schedule window).
 * Critical first, then newest published.
 */
export const getActivePlatformAnnouncementsService = async () => {
    const { rows } = await pool.query(
        `SELECT *
         FROM platform_announcements
         WHERE status = 'published'
           AND starts_at <= now()
           AND (ends_at IS NULL OR ends_at > now())
         ORDER BY
            CASE severity WHEN 'critical' THEN 0 ELSE 1 END,
            COALESCE(published_at, starts_at) DESC
         LIMIT 20`
    );
    return {
        announcements: rows.map(mapRow),
        image_specs: ANNOUNCEMENT_IMAGE_SPECS,
    };
};

export const createPlatformAnnouncementService = async (payload = {}, { userId } = {}) => {
    const title = String(payload.title || "").trim();
    if (!title) {
        throw Object.assign(new Error("title is required."), { status: 400 });
    }

    const severity = assertSeverity(payload.severity);
    const status = assertStatus(payload.status || "draft");
    const body = trimOrNull(payload.body, 4000);
    const cta_label = trimOrNull(payload.cta_label, 80);
    const cta_url = trimOrNull(payload.cta_url, 500);
    const web_image_key = trimOrNull(payload.web_image_key, 512);
    const mobile_image_key = trimOrNull(payload.mobile_image_key, 512);
    const dismissible = payload.dismissible === false ? false : true;
    const starts_at = parseDate(payload.starts_at, "starts_at") || new Date().toISOString();
    const ends_at = parseDate(payload.ends_at, "ends_at");

    if (status === "published" && severity === "critical" && !mobile_image_key && !web_image_key) {
        throw Object.assign(
            new Error("Critical announcements need at least a web or mobile image before publishing."),
            { status: 400 }
        );
    }

    const id = uuidv4();
    const published_at = status === "published" ? new Date().toISOString() : null;

    const { rows } = await pool.query(
        `INSERT INTO platform_announcements (
            id, title, body, severity, status, cta_label, cta_url,
            web_image_key, mobile_image_key, dismissible, starts_at, ends_at,
            published_at, created_by, created_at, updated_at
         ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now(), now()
         )
         RETURNING *`,
        [
            id,
            title.slice(0, 200),
            body,
            severity,
            status,
            cta_label,
            cta_url,
            web_image_key,
            mobile_image_key,
            dismissible,
            starts_at,
            ends_at,
            published_at,
            userId || null,
        ]
    );
    return mapRow(rows[0]);
};

export const updatePlatformAnnouncementService = async (id, payload = {}) => {
    if (!id) {
        throw Object.assign(new Error("id is required."), { status: 400 });
    }
    const existing = await pool.query(`SELECT * FROM platform_announcements WHERE id = $1`, [id]);
    const row = existing.rows[0];
    if (!row) {
        throw Object.assign(new Error("Announcement not found."), { status: 404 });
    }

    const title =
        payload.title !== undefined ? String(payload.title || "").trim().slice(0, 200) : row.title;
    if (!title) {
        throw Object.assign(new Error("title is required."), { status: 400 });
    }

    const severity =
        payload.severity !== undefined ? assertSeverity(payload.severity) : row.severity;
    const status = payload.status !== undefined ? assertStatus(payload.status) : row.status;
    const body = payload.body !== undefined ? trimOrNull(payload.body, 4000) : row.body;
    const cta_label =
        payload.cta_label !== undefined ? trimOrNull(payload.cta_label, 80) : row.cta_label;
    const cta_url = payload.cta_url !== undefined ? trimOrNull(payload.cta_url, 500) : row.cta_url;
    const web_image_key =
        payload.web_image_key !== undefined
            ? trimOrNull(payload.web_image_key, 512)
            : row.web_image_key;
    const mobile_image_key =
        payload.mobile_image_key !== undefined
            ? trimOrNull(payload.mobile_image_key, 512)
            : row.mobile_image_key;
    const dismissible =
        payload.dismissible !== undefined ? payload.dismissible !== false : row.dismissible;
    const starts_at =
        payload.starts_at !== undefined
            ? parseDate(payload.starts_at, "starts_at") || row.starts_at
            : row.starts_at;
    const ends_at =
        payload.ends_at !== undefined ? parseDate(payload.ends_at, "ends_at") : row.ends_at;

    if (status === "published" && severity === "critical" && !mobile_image_key && !web_image_key) {
        throw Object.assign(
            new Error("Critical announcements need at least a web or mobile image before publishing."),
            { status: 400 }
        );
    }

    let published_at = row.published_at;
    if (status === "published" && !published_at) {
        published_at = new Date().toISOString();
    }
    if (status !== "published") {
        published_at = status === "draft" ? null : published_at;
    }

    const { rows } = await pool.query(
        `UPDATE platform_announcements SET
            title = $2,
            body = $3,
            severity = $4,
            status = $5,
            cta_label = $6,
            cta_url = $7,
            web_image_key = $8,
            mobile_image_key = $9,
            dismissible = $10,
            starts_at = $11,
            ends_at = $12,
            published_at = $13,
            updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [
            id,
            title,
            body,
            severity,
            status,
            cta_label,
            cta_url,
            web_image_key,
            mobile_image_key,
            dismissible,
            starts_at,
            ends_at,
            published_at,
        ]
    );
    return mapRow(rows[0]);
};
