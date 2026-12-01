import { v4 as uuidv4 } from "uuid";
import { handleResponse } from "../util/handleresponse.js";
import { createUpload, s3Configured } from "../util/s3Upload.js";
import {
    ANNOUNCEMENT_IMAGE_SPECS,
    createPlatformAnnouncementService,
    getActivePlatformAnnouncementsService,
    getPlatformAnnouncementService,
    listPlatformAnnouncementsService,
    updatePlatformAnnouncementService,
} from "../models/platformAnnouncement.js";

const EXTENSION_BY_MIME = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
};

export const uploadAnnouncementImage = createUpload({
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    metadata: (_req, file, cb) => cb(null, { fieldName: file.fieldname }),
    key: (_req, file, cb) => {
        const ext = EXTENSION_BY_MIME[String(file.mimetype || "").toLowerCase()] || ".jpg";
        cb(null, `platform/announcements/${uuidv4()}${ext}`);
    },
});

export const listPlatformAnnouncements = async (req, res, next) => {
    try {
        const rows = await listPlatformAnnouncementsService({ status: req.query.status });
        handleResponse(res, 200, "Platform announcements.", {
            announcements: rows,
            image_specs: ANNOUNCEMENT_IMAGE_SPECS,
        });
    } catch (error) {
        if (error.status === 400) return handleResponse(res, 400, error.message, null);
        next(error);
    }
};

export const getPlatformAnnouncement = async (req, res, next) => {
    try {
        const row = await getPlatformAnnouncementService(req.params.id);
        handleResponse(res, 200, "Platform announcement.", row);
    } catch (error) {
        if (error.status === 404) return handleResponse(res, 404, error.message, null);
        next(error);
    }
};

export const getActivePlatformAnnouncements = async (req, res, next) => {
    try {
        const data = await getActivePlatformAnnouncementsService();
        handleResponse(res, 200, "Active platform announcements.", data);
    } catch (error) {
        next(error);
    }
};

export const createPlatformAnnouncement = async (req, res, next) => {
    try {
        const created = await createPlatformAnnouncementService(req.body, {
            userId: req.user?.id,
        });
        handleResponse(res, 201, "Announcement created.", created);
    } catch (error) {
        if (error.status === 400) return handleResponse(res, 400, error.message, null);
        next(error);
    }
};

export const updatePlatformAnnouncement = async (req, res, next) => {
    try {
        const updated = await updatePlatformAnnouncementService(req.params.id, req.body);
        handleResponse(res, 200, "Announcement updated.", updated);
    } catch (error) {
        if (error.status === 404) return handleResponse(res, 404, error.message, null);
        if (error.status === 400) return handleResponse(res, 400, error.message, null);
        next(error);
    }
};

export const uploadPlatformAnnouncementImage = async (req, res, next) => {
    try {
        if (!s3Configured) {
            return handleResponse(res, 503, "File uploads require S3 configuration.", null);
        }
        const target = String(req.body?.target || req.query?.target || "web")
            .trim()
            .toLowerCase();
        if (target !== "web" && target !== "mobile") {
            return handleResponse(res, 400, "target must be web or mobile.", null);
        }
        const file = req.file || (Array.isArray(req.files) ? req.files[0] : null);
        if (!file?.key) {
            return handleResponse(res, 400, "Image file is required.", null);
        }
        const spec = ANNOUNCEMENT_IMAGE_SPECS[target];
        handleResponse(res, 200, "Image uploaded.", {
            key: file.key,
            target,
            required: spec,
        });
    } catch (error) {
        next(error);
    }
};
