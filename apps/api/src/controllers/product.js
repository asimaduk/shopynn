import { getClientIp } from "../util/clientIp.js";
import { createProductService, deleteProductService, getAllProductsService, getProductsByCategoryService, getProductByIdService, getProductVariantsService, getProductBySlugService, updateProductImagesService, updateProductService, toggleProductStatusService, changeProductPriceService, getAllTransfersService, createTransferService, getTransferByIdService, getAllProductsCountService, getProductsForExportService, getCatalogService, getCatalogProductByIdService, importProductRowService } from "../models/product.js";
import { receiveTransferService } from "../models/transfer.js";
import { createAuditLogService } from "../models/auditLog.js";
import { handleResponse } from "../util/handleresponse.js";
import { assertTenantOwnsRecords } from "../util/tenantScope.js";

const assertOwnProduct = (req, productId) => assertTenantOwnsRecords(req.user.tenant_id, { productIds: [productId] });

export const createProduct = async (req, res, next) => {
    try {
        const warehouseIds = (req.body.warehouse_quantities || []).map((w) => w?.warehouse_id);
        await assertTenantOwnsRecords(req.user.tenant_id, { warehouseIds: [...warehouseIds, req.body.warehouse_id] });
        const newProduct = await createProductService(req.body);
        handleResponse(res, 201, "Product creation success.", newProduct);
    } catch (error) {
        if (error?.status) {
            return handleResponse(res, error.status, error.message);
        }
        next(error);
    }
}

/** Bulk sheet row: create product or add opening stock to an existing SKU at a store. */
export const importProductRow = async (req, res, next) => {
    try {
        const result = await importProductRowService(req.body);
        handleResponse(res, result.created ? 201 : 200, result.message, result);
    } catch (error) {
        if (error?.status) {
            return handleResponse(res, error.status, error.message);
        }
        next(error);
    }
}

export const getAllProducts = async (req, res, next) => {
    try {
        const products = await getAllProductsService(req.user, req.query);
        handleResponse(res, 200, "Products list.", products);
    } catch (error) {
        next(error);
    }
}

export const getCatalog = async (req, res, next) => {
    try {
        const products = await getCatalogService(req.user, req.query);
        handleResponse(res, 200, "Catalog list.", products);
    } catch (error) {
        if (error.message?.includes("required")) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
}

export const getCatalogProductById = async (req, res, next) => {
    try {
        const product = await getCatalogProductByIdService(req.user, req.params.id, req.query);
        if (!product) return handleResponse(res, 404, "Not found.");
        handleResponse(res, 200, "Catalog product found.", product);
    } catch (error) {
        if (error.message?.includes("required")) {
            return handleResponse(res, 400, error.message);
        }
        next(error);
    }
}

export const getProductsByCategory = async (req, res, next) => {
    try {
        const products = await getProductsByCategoryService(req.user, req.params.categoryId, req.query);
        handleResponse(res, 200, "Products list by category.", products);
    } catch (error) {
        next(error);
    }
}

export const getAllProductsCount = async (req, res, next) => {
    try {
        const count = await getAllProductsCountService(req.user);
        handleResponse(res, 200, "Products count.", count);
    } catch (error) {
        next(error);
    }
}

export const getProductsForExport = async (req, res, next) => {
    try {
        const products = await getProductsForExportService(req.user, req.query);
        handleResponse(res, 200, "Products list.", products);
    } catch (error) {
        next(error);
    }
}

export const getAllTransfers = async (req, res, next) => {
    try {
        const transfers = await getAllTransfersService(req.user, req.query);
        handleResponse(res, 200, "Transfers list.", transfers);
    } catch (error) {
        next(error);
    }
}

export const createTransfer = async (req, res, next) => {
    try {
        const newPurchase = await createTransferService(req.body);
        handleResponse(res, 201, "Transfer sent — waiting for destination to receive.", newPurchase);
    } catch (error) {
        // console.log('create err',typeof error);
        if(typeof error == 'object' && error.constraint === 'transfers_invoice_number_key') {
            // console.log('invoice number exists');
            handleResponse(res, 200, "Reference number already exists.", {status: 409})
        }
        else {
            next(error);
        }
    }
}

export const receiveTransfer = async (req, res, next) => {
    try {
        const received = await receiveTransferService(req.user, req.params.id, req.body);
        if (req.user && received?.id) {
            await createAuditLogService({
                user_id: req.user.id,
                tenant_id: req.user.tenant_id,
                action: "TRANSFER_RECEIVE",
                entity_type: "transfer",
                entity_id: received.id,
                details: JSON.stringify({
                    all_received: Boolean(req.body?.all_received ?? req.body?.allReceived),
                    shortfalls: received.shortfalls || [],
                }),
                ip_address: getClientIp(req),
            });
        }
        handleResponse(res, 200, "Transfer received.", received);
    } catch (error) {
        next(error);
    }
};

export const getProductById = async (req, res, next) => {
    try {
        await assertOwnProduct(req, req.params.id);
        const product = await getProductByIdService(req.params.id);
        if(!product) return handleResponse(res, 404, "Not found.")
        handleResponse(res, 200, "Product found.", product);
    } catch (error) {
        next(error);
    }
}

export const getProductVariants = async (req, res, next) => {
    try {
        await assertOwnProduct(req, req.params.id);
        const variants = await getProductVariantsService(req.user.tenant_id, req.params.id);
        handleResponse(res, 200, "Product variants.", variants);
    } catch (error) {
        next(error);
    }
};

export const getProductBySlug = async (req, res, next) => {
    try {
        const product = await getProductBySlugService(req.params.slug, req.user.tenant_id);
        if(!product) return handleResponse(res, 404, "Not found.")
        handleResponse(res, 200, "Product found.", product);
    } catch (error) {
        next(error);
    }
}

export const getAllTransferById = async (req, res, next) => {
    try {
        const transfer = await getTransferByIdService(req.user, req.params.id);
        if(!transfer) return handleResponse(res, 404, "Not found.")
        handleResponse(res, 200, "Transfer found.", transfer);
    } catch (error) {
        next(error);
    }
}

export const updateProduct = async (req, res, next) => {
    try {
        await assertOwnProduct(req, req.params.id);
        const updatedProduct = await updateProductService({...req.body, id: req.params.id});
        if(!updatedProduct) return handleResponse(res, 404, "Not found.")
        handleResponse(res, 201, "Product updated.", updatedProduct);
    } catch (error) {
        if (error?.status) {
            return handleResponse(res, error.status, error.message);
        }
        next(error);
    }
}

export const changeProductStatus = async (req, res, next) => {
    try {
        await assertOwnProduct(req, req.body.id);
        const updatedProduct = await toggleProductStatusService(req.body);
        if(!updatedProduct) return handleResponse(res, 404, "Not found.")
        handleResponse(res, 201, "Product status updated.", updatedProduct);
    } catch (error) {
        next(error);
    }
}

export const updateProductImages = async (req, res, next) => {
    try {
        await assertOwnProduct(req, req.body.id);
        const updatedProduct = await updateProductImagesService({ ...req.body, tenant_id: req.user.tenant_id });
        if(!updatedProduct) return handleResponse(res, 404, "Not found.")
        handleResponse(res, 201, "Product updated.", updatedProduct);
    } catch (error) {
        next(error);
    }
}

export const uploadProductImages = async (req, res, next) => {
    try {
        if (!req.files || !req.files.length) {
            return handleResponse(res, 400, "No files uploaded.", null);
        }
        const id = req.params.id;
        await assertOwnProduct(req, id);
        const findKey = (name) => {
            const f = req.files.find(f => f.fieldname === name);
            return f ? f.key : null;
        };
        const payload = {
            id,
            tenant_id: req.user.tenant_id,
            thumbnail: findKey("thumbnail"),
            picture1: findKey("picture1"),
            picture2: findKey("picture2"),
            picture3: findKey("picture3"),
            picture4: findKey("picture4"),
        };
        const updatedProduct = await updateProductImagesService(payload);
        if (!updatedProduct) return handleResponse(res, 404, "Not found.");
        handleResponse(res, 201, "Product images uploaded.", updatedProduct);
    } catch (error) {
        next(error);
    }
}

export const changeProductPrice = async (req, res, next) => {
    try {
        const { id, unit_price, alt_price } = req.body;
        if (!id) {
            return handleResponse(res, 400, "id is required.", null);
        }
        await assertOwnProduct(req, id);
        const change = await changeProductPriceService({ id, unit_price, alt_price });
        if (!change) {
            return handleResponse(res, 404, "Not found.", null);
        }

        const user = req.user;
        if (user) {
            await createAuditLogService({
                user_id: user.id,
                tenant_id: user.tenant_id,
                action: "PRODUCT_PRICE_CHANGE",
                entity_type: "product",
                entity_id: id,
                details: JSON.stringify({
                    before: {
                        unit_price: change.before.unit_price,
                        alt_price: change.before.alt_price,
                    },
                    after: {
                        unit_price: change.after.unit_price,
                        alt_price: change.after.alt_price,
                    },
                }),
                ip_address: getClientIp(req),
            });
        }

        handleResponse(res, 200, "Product price updated.", change.after);
    } catch (error) {
        next(error);
    }
}

export const deleteProduct = async (req, res, next) => {
    try {
        await assertOwnProduct(req, req.params.id);
        const updatedProduct = await deleteProductService(req.params.id);
        if(!updatedProduct) return handleResponse(res, 404, "Not found.")
        handleResponse(res, 201, "Product deleted/updated.", updatedProduct);
    } catch (error) {
        next(error);
    }
}