import { v4 as uuidv4 } from "uuid";
import { handleResponse } from "../util/handleresponse.js";
import { createUpload, s3Configured } from "../util/s3Upload.js";
import {
    createPlatformArticleService,
    deletePlatformArticleService,
    getPlatformArticleService,
    getPublishedPlatformArticleBySlugService,
    listPlatformArticlesService,
    updatePlatformArticleService,
} from "../models/platformArticle.js";

const EXTENSION_BY_MIME = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
};

export const uploadArticleImage = createUpload({
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    metadata: (_req, file, cb) => cb(null, { fieldName: file.fieldname }),
    key: (_req, file, cb) => {
        const ext = EXTENSION_BY_MIME[String(file.mimetype || "").toLowerCase()] || ".jpg";
        cb(null, `platform/articles/${uuidv4()}${ext}`);
    },
});

export const listPlatformArticles = async (req, res, next) => {
    try {
        const rows = await listPlatformArticlesService({ status: req.query.status });
        handleResponse(res, 200, "Platform articles.", { articles: rows });
    } catch (error) {
        if (error.status === 400) return handleResponse(res, 400, error.message, null);
        next(error);
    }
};

export const getPlatformArticle = async (req, res, next) => {
    try {
        const row = await getPlatformArticleService(req.params.id);
        handleResponse(res, 200, "Platform article.", row);
    } catch (error) {
        if (error.status === 404) return handleResponse(res, 404, error.message, null);
        next(error);
    }
};

export const getPublicPlatformArticleBySlug = async (req, res, next) => {
    try {
        const row = await getPublishedPlatformArticleBySlugService(req.params.slug);
        handleResponse(res, 200, "Article.", row);
    } catch (error) {
        if (error.status === 404) return handleResponse(res, 404, error.message, null);
        next(error);
    }
};

export const createPlatformArticle = async (req, res, next) => {
    try {
        const created = await createPlatformArticleService(req.body, { userId: req.user?.id });
        handleResponse(res, 201, "Article created.", created);
    } catch (error) {
        if (error.status === 400 || error.status === 409) {
            return handleResponse(res, error.status, error.message, null);
        }
        next(error);
    }
};

export const updatePlatformArticle = async (req, res, next) => {
    try {
        const updated = await updatePlatformArticleService(req.params.id, req.body);
        handleResponse(res, 200, "Article updated.", updated);
    } catch (error) {
        if (error.status === 400 || error.status === 404 || error.status === 409) {
            return handleResponse(res, error.status, error.message, null);
        }
        next(error);
    }
};

export const deletePlatformArticle = async (req, res, next) => {
    try {
        const result = await deletePlatformArticleService(req.params.id);
        handleResponse(res, 200, "Article deleted.", result);
    } catch (error) {
        if (error.status === 404) return handleResponse(res, 404, error.message, null);
        next(error);
    }
};

export const uploadPlatformArticleImage = async (req, res, next) => {
    try {
        if (!s3Configured) {
            return handleResponse(res, 503, "File uploads require S3 configuration.", null);
        }
        const file = req.file || (Array.isArray(req.files) ? req.files[0] : null);
        if (!file?.key) {
            return handleResponse(res, 400, "Image file is required.", null);
        }
        handleResponse(res, 200, "Image uploaded.", { key: file.key });
    } catch (error) {
        next(error);
    }
};
