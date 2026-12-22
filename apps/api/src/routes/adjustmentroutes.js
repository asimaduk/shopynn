import express from "express";
import { createAdjustment, getAdjustmentsSummary, getAllAdjustmentDetails, getAllAdjustments } from "../controllers/adjustment.js";
import { requireAnyPermission, requirePermission } from "../middleware/requirePermission.js";
import requireFeature, { requireAnyFeature } from "../middleware/requireFeature.js";

const router = express.Router();

router.post("/", requireFeature("adjustments.create"), requirePermission("adjustments.create"), createAdjustment);
router.get("/summary", requireFeature("adjustments.view"), requirePermission("adjustments.view"), getAdjustmentsSummary);
router.get("/", requireFeature("adjustments.view"), requirePermission("adjustments.view"), getAllAdjustments);
router.get(
    "/details-list",
    requireAnyFeature("adjustments.details.view", "adjustments.view"),
    requireAnyPermission("adjustments.details.view", "adjustments.view"),
    getAllAdjustmentDetails
);

export default router;
