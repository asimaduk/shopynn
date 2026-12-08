import express from "express";
import auth from "../middleware/auth.js";
import { requirePermission } from "../middleware/requirePermission.js";
import { getTaxSettings, updateTaxSettings } from "../controllers/tenantTax.js";

const router = express.Router();

router.get("/", auth, requirePermission("settings.view"), getTaxSettings);
router.put("/", auth, requirePermission("receipt_settings.update"), updateTaxSettings);

export default router;