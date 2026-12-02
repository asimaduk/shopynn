import express from "express";
import auth from "../middleware/auth.js";
import requireActiveSubscription from "../middleware/requireActiveSubscription.js";
import { requirePermission } from "../middleware/requirePermission.js";
import { uploadLimit } from "../middleware/rateLimit.js";
import {
    createPlatformArticle,
    deletePlatformArticle,
    getPlatformArticle,
    getPublicPlatformArticleBySlug,
    listPlatformArticles,
    updatePlatformArticle,
    uploadArticleImage,
    uploadPlatformArticleImage,
} from "../controllers/platformArticle.js";

const router = express.Router();

const requirePlatformAdmin = [
    auth,
    requireActiveSubscription,
    requirePermission("tenants.directory.view"),
];

/** Public reader for published articles linked from announcements. */
router.get("/public/:slug", getPublicPlatformArticleBySlug);

router.get("/", ...requirePlatformAdmin, listPlatformArticles);
router.post("/", ...requirePlatformAdmin, createPlatformArticle);
router.post(
    "/upload-image",
    ...requirePlatformAdmin,
    uploadLimit,
    uploadArticleImage.single("image"),
    uploadPlatformArticleImage
);
router.get("/:id", ...requirePlatformAdmin, getPlatformArticle);
router.put("/:id", ...requirePlatformAdmin, updatePlatformArticle);
router.delete("/:id", ...requirePlatformAdmin, deletePlatformArticle);

export default router;
