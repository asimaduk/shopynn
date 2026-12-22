import express from "express";
import {
    getStockCountsHistory,
    getStockCountById,
    createStockCount,
} from "../controllers/stockcount.js";
import { requireAnyPermission, requirePermission } from "../middleware/requirePermission.js";
import requireFeature, { requireAnyFeature } from "../middleware/requireFeature.js";

const router = express.Router();

router.get("/", requireFeature("stock_counts.view"), requirePermission("stock_counts.view"), getStockCountsHistory);
router.get(
    "/:id",
    requireAnyFeature("stock_counts.details.view", "stock_counts.view"),
    requireAnyPermission("stock_counts.details.view", "stock_counts.view"),
    getStockCountById
);
router.post("/", requireFeature("stock_counts.create"), requirePermission("stock_counts.create"), createStockCount);

export default router;
