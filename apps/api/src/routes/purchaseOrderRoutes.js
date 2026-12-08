import express from "express";
import auth from "../middleware/auth.js";
import { requirePermission } from "../middleware/requirePermission.js";
import {
    cancelPurchaseOrder,
    createPurchaseOrder,
    getPurchaseOrderById,
    listPurchaseOrders,
    receivePurchaseOrder,
    updatePurchaseOrder,
} from "../controllers/purchaseOrder.js";

const router = express.Router();

router.get("/", auth, requirePermission("purchase_orders.view"), listPurchaseOrders);
router.post("/", auth, requirePermission("purchase_orders.create"), createPurchaseOrder);
router.get("/:id", auth, requirePermission("purchase_orders.view"), getPurchaseOrderById);
router.put("/:id", auth, requirePermission("purchase_orders.create"), updatePurchaseOrder);
router.post("/:id/cancel", auth, requirePermission("purchase_orders.create"), cancelPurchaseOrder);
router.post("/:id/receive", auth, requirePermission("purchase_orders.receive"), receivePurchaseOrder);

export default router;