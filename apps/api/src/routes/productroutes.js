import express from "express";
import { createProduct, importProductRow, getAllProducts, getProductsByCategory, updateProduct, updateProductImages, uploadProductImages, changeProductPrice, getProductById, getProductVariants, deleteProduct, getProductBySlug, changeProductStatus, getAllTransfers, createTransfer, receiveTransfer, getAllTransferById, getAllProductsCount, getProductsForExport, getCatalog, getCatalogProductById } from "../controllers/product.js";
import { uploadImages } from "../controllers/image.js";
import { requireAnyPermission, requirePermission } from "../middleware/requirePermission.js";
import requireFeature from "../middleware/requireFeature.js";
import { blockDemoSensitive } from "../middleware/blockDemoSensitive.js";

const router = express.Router();

router.post("/", requirePermission("products.create"), createProduct);
router.post("/import-row", requirePermission("products.create"), importProductRow);
router.put("/toggle-status", requirePermission("products.toggle_status"), changeProductStatus);
router.post("/change-price", requirePermission("products.change_price"), changeProductPrice);
router.get("/", requirePermission("products.view"), getAllProducts);
router.get("/catalog", requireFeature("orders.view"), requirePermission("orders.view"), getCatalog);
router.get("/catalog/:id", requireFeature("orders.view"), requirePermission("orders.view"), getCatalogProductById);
router.get("/by-category/:categoryId", requireAnyPermission("products.by_category.view", "products.view"), getProductsByCategory);
router.put("/:id", requirePermission("products.update"), updateProduct);
router.get("/count", requirePermission("products.view"), getAllProductsCount);
router.get("/export", requirePermission("products.export"), getProductsForExport);
router.get("/transfers", requirePermission("transfers.view"), getAllTransfers);
router.get("/transfers/:id", requireAnyPermission("transfers.details.view", "transfers.view"), getAllTransferById);
router.post("/transfers", requirePermission("transfers.create"), createTransfer);
router.post(
    "/transfers/:id/receive",
    requireAnyPermission("transfers.receive", "transfers.create"),
    receiveTransfer
);
router.get("/slug/:slug", requirePermission("products.view"), getProductBySlug);
router.get("/:id/variants", requirePermission("products.view"), getProductVariants);
router.get("/:id", requirePermission("products.view"), getProductById);
router.post("/update-images", requirePermission("products.update_images"), blockDemoSensitive, updateProductImages);
router.post("/:id/images/upload", requirePermission("products.update_images"), blockDemoSensitive, uploadImages.any(), uploadProductImages);
router.delete("/:id", requirePermission("products.delete"), deleteProduct);

export default router;