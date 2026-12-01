import express from "express";
import auth from "../middleware/auth.js";
import requireActiveSubscription from "../middleware/requireActiveSubscription.js";
import { requirePermission } from "../middleware/requirePermission.js";
import { uploadLimit } from "../middleware/rateLimit.js";
import {
    createPlatformAnnouncement,
    getActivePlatformAnnouncements,
    getPlatformAnnouncement,
    listPlatformAnnouncements,
    updatePlatformAnnouncement,
    uploadAnnouncementImage,
    uploadPlatformAnnouncementImage,
} from "../controllers/platformAnnouncement.js";

const router = express.Router();

const requirePlatformAdmin = [
    auth,
    requireActiveSubscription,
    requirePermission("tenants.directory.view"),
];

/** Any signed-in shop user — banner / critical modal. */
router.get("/active", auth, requireActiveSubscription, getActivePlatformAnnouncements);

router.get("/", ...requirePlatformAdmin, listPlatformAnnouncements);
router.post("/", ...requirePlatformAdmin, createPlatformAnnouncement);
router.post(
    "/upload-image",
    ...requirePlatformAdmin,
    uploadLimit,
    uploadAnnouncementImage.single("image"),
    uploadPlatformAnnouncementImage
);
router.get("/:id", ...requirePlatformAdmin, getPlatformAnnouncement);
router.put("/:id", ...requirePlatformAdmin, updatePlatformAnnouncement);

export default router;
