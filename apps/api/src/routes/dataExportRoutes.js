import express from "express";
import auth from "../middleware/auth.js";
import requireFeature from "../middleware/requireFeature.js";
import { requireAnyPermission } from "../middleware/requirePermission.js";
import { getDataBackup } from "../controllers/dataExport.js";

const router = express.Router();

router.get(
    "/backup",
    auth,
    requireFeature("data_export.run"),
    requireAnyPermission("data_export.run", "products.export"),
    getDataBackup
);

export default router;