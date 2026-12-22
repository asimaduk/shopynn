import express from "express";
import auth from "../middleware/auth.js";
import { createBulkUpdates, createStockCorrection, getAllInventories, getExpiringInventories, getInventoryCount, getLowStockInventories, getNegativeStockInventories, getSlowMovingInventories, getStockSummary, getTopSellingInventories, setInventoryReorderLevel } from "../controllers/inventory.js";
import { requireAnyPermission, requirePermission } from "../middleware/requirePermission.js";
import requireFeature, { requireAnyFeature } from "../middleware/requireFeature.js";

const router = express.Router();

router.get("/", auth, requirePermission("inventory.view"), getAllInventories);
router.get("/count", auth, requirePermission("inventory.view"), getInventoryCount);
router.get("/low-stock", auth, requireAnyPermission("inventory.low_stock.view", "inventory.view"), getLowStockInventories);
router.get("/negative-stock", auth, requirePermission("inventory.view"), getNegativeStockInventories);
router.get("/slow-moving", auth, requirePermission("inventory.view"), getSlowMovingInventories);
router.get("/expiring", auth, requireAnyPermission("inventory.expiring.view", "inventory.view"), getExpiringInventories);
router.get("/top-selling", auth, requirePermission("inventory.view"), getTopSellingInventories);
router.get("/summary", auth, requirePermission("inventory.view"), getStockSummary);
router.patch("/:id/reorder-level", auth, requirePermission("products.update"), setInventoryReorderLevel);
router.post(
    "/correct",
    auth,
    requireFeature("inventory.correct"),
    requirePermission("inventory.correct"),
    createStockCorrection
);
router.post(
    "/updates",
    auth,
    requireAnyFeature("adjustments.create", "stock_counts.create"),
    requireAnyPermission("adjustments.create", "stock_counts.create"),
    createBulkUpdates
);

export default router;