import pool from "../config/db.js";
import { v4 as uuidv4 } from "uuid";

const STATUSES = new Set(["draft", "published", "archived"]);

const trimOrNull = (v, max = 2000) => {
    if (v === undefined || v === null) return null;
    const s = String(v).trim();
    if (!s) return null;
    return s.slice(0, max);
};

const assertStatus = (raw) => {
    const s = String(raw || "draft").trim().toLowerCase();
    if (!STATUSES.has(s)) {
        throw Object.assign(new Error("status must be draft, published, or archived."), { status: 400 });
    }
    return s;
};

export const slugifyArticle = (raw) => {
    const base = String(raw || "")
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 140);
    return base;
};

export const listPlatformArticlesService = async ({ status } = {}) => {
    const params = [];
    let where = "";
    if (status) {
        params.push(assertStatus(status));
        where = `WHERE status = $1`;
    }
    const { rows } = await pool.query(
        `SELECT *
         FROM platform_articles
         ${where}
         ORDER BY
            CASE status WHEN 'published' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END,
            COALESCE(published_at, created_at) DESC`,
        params
    );
    return rows;
};

export const getPlatformArticleService = async (id) => {
    const { rows } = await pool.query(`SELECT * FROM platform_articles WHERE id = $1`, [id]);
    if (!rows[0]) {
        throw Object.assign(new Error("Article not found."), { status: 404 });
    }
    return rows[0];
};

export const getPublishedPlatformArticleBySlugService = async (slug) => {
    const clean = slugifyArticle(slug);
    if (!clean) {
        throw Object.assign(new Error("Article not found."), { status: 404 });
    }
    const { rows } = await pool.query(
        `SELECT id, slug, title, summary, body, cover_image_key, published_at, updated_at
         FROM platform_articles
         WHERE slug = $1 AND status = 'published'`,
        [clean]
    );
    if (!rows[0]) {
        throw Object.assign(new Error("Article not found."), { status: 404 });
    }
    return rows[0];
};

export const createPlatformArticleService = async (payload = {}, { userId } = {}) => {
    const title = String(payload.title || "").trim();
    if (!title) {
        throw Object.assign(new Error("title is required."), { status: 400 });
    }
    const body = String(payload.body || "").trim();
    if (!body) {
        throw Object.assign(new Error("body is required."), { status: 400 });
    }

    const slug = slugifyArticle(payload.slug || title);
    if (!slug) {
        throw Object.assign(new Error("A valid slug is required."), { status: 400 });
    }

    const status = assertStatus(payload.status || "draft");
    const summary = trimOrNull(payload.summary, 600);
    const cover_image_key = trimOrNull(payload.cover_image_key, 512);
    const id = uuidv4();
    const publishedAt = status === "published" ? new Date().toISOString() : null;

    try {
        const { rows } = await pool.query(
            `INSERT INTO platform_articles (
                id, slug, title, summary, body, cover_image_key,
                status, published_at, created_by
            ) VALUES (
                $1, $2, $3, $4, $5, $6,
                $7, $8, $9
            ) RETURNING *`,
            [id, slug, title.slice(0, 240), summary, body, cover_image_key, status, publishedAt, userId || null]
        );
        return rows[0];
    } catch (err) {
        if (err?.code === "23505") {
            throw Object.assign(new Error("An article with this slug already exists."), { status: 409 });
        }
        throw err;
    }
};

export const updatePlatformArticleService = async (id, payload = {}) => {
    const existing = await pool.query(`SELECT * FROM platform_articles WHERE id = $1`, [id]);
    const row = existing.rows[0];
    if (!row) {
        throw Object.assign(new Error("Article not found."), { status: 404 });
    }

    const title = payload.title !== undefined ? String(payload.title || "").trim() : row.title;
    if (!title) {
        throw Object.assign(new Error("title is required."), { status: 400 });
    }
    const body = payload.body !== undefined ? String(payload.body || "").trim() : row.body;
    if (!body) {
        throw Object.assign(new Error("body is required."), { status: 400 });
    }
    const slug = payload.slug !== undefined ? slugifyArticle(payload.slug) : row.slug;
    if (!slug) {
        throw Object.assign(new Error("A valid slug is required."), { status: 400 });
    }

    const status = payload.status !== undefined ? assertStatus(payload.status) : row.status;
    const summary = payload.summary !== undefined ? trimOrNull(payload.summary, 600) : row.summary;
    const cover_image_key =
        payload.cover_image_key !== undefined
            ? trimOrNull(payload.cover_image_key, 512)
            : row.cover_image_key;
    const publishedAt =
        status === "published" ? row.published_at || new Date().toISOString() : row.published_at;

    try {
        const { rows } = await pool.query(
            `UPDATE platform_articles SET
                slug = $1,
                title = $2,
                summary = $3,
                body = $4,
                cover_image_key = $5,
                status = $6,
                published_at = $7,
                updated_at = now()
             WHERE id = $8
             RETURNING *`,
            [slug, title.slice(0, 240), summary, body, cover_image_key, status, publishedAt, id]
        );
        return rows[0];
    } catch (err) {
        if (err?.code === "23505") {
            throw Object.assign(new Error("An article with this slug already exists."), { status: 409 });
        }
        throw err;
    }
};

export const deletePlatformArticleService = async (id) => {
    const { rowCount } = await pool.query(`DELETE FROM platform_articles WHERE id = $1`, [id]);
    if (!rowCount) {
        throw Object.assign(new Error("Article not found."), { status: 404 });
    }
    return { deleted: true };
};
