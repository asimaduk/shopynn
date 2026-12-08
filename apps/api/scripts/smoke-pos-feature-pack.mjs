#!/usr/bin/env node
/**
 * Smoke-test POS feature pack services against the seeded test account.
 * Usage: node --env-file=.env scripts/smoke-pos-feature-pack.mjs
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { v4 as uuidv4 } from "uuid";

const { default: pool } = await import("../src/config/db.js");
const { computeSaleTax } = await import("../src/utils/computeSaleTax.js");
const {
	openPosShiftService,
	closePosShiftService,
	getCurrentPosShiftService,
	getPosShiftZReportService,
} = await import("../src/models/posShift.js");
const {
	upsertTenantTaxSettingsService,
	getTenantTaxSettingsService,
} = await import("../src/models/tenantTax.js");
const {
	createPurchaseOrderService,
	receivePurchaseOrderService,
	getPurchaseOrderByIdService,
	listPurchaseOrdersService,
} = await import("../src/models/purchaseOrder.js");
const { buildDataBackupService } = await import("../src/models/dataExport.js");
const { getSlowMovingInventoriesService } = await import("../src/models/inventory.js");
const { createSaleService } = await import("../src/models/sale.js");

const failures = [];
function ok(label) {
	console.log(`  ✓ ${label}`);
}
function fail(label, err) {
	failures.push(`${label}: ${err?.message || err}`);
	console.error(`  ✗ ${label}: ${err?.message || err}`);
}

async function main() {
	const tenantRes = await pool.query(
		`SELECT id FROM tenants WHERE name = 'Shopynn Test Store' LIMIT 1`
	);
	const tenantId = tenantRes.rows[0]?.id;
	assert.ok(tenantId, "Shopynn Test Store missing — run seed:test");

	const userRes = await pool.query(
		`SELECT id, email, tenant_id FROM users WHERE email = 'test@shopynn.local' AND tenant_id = $1 LIMIT 1`,
		[tenantId]
	);
	const user = userRes.rows[0];
	assert.ok(user, "test user missing");
	user.permissions = [
		"sales.create",
		"pos_shifts.view",
		"pos_shifts.open",
		"pos_shifts.close",
		"purchase_orders.view",
		"purchase_orders.create",
		"purchase_orders.receive",
		"data_export.run",
		"products.export",
	];

	const whRes = await pool.query(
		`SELECT id, name FROM warehouses WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT 1`,
		[tenantId]
	);
	const warehouseId = whRes.rows[0]?.id;
	assert.ok(warehouseId, "warehouse missing");

	let product = (
		await pool.query(
			`SELECT id, name, unit_price, alt_price, allows_fractional_qty, qty_step, min_order_qty, is_taxable
			 FROM products WHERE tenant_id = $1 AND is_active IS NOT FALSE LIMIT 1`,
			[tenantId]
		)
	).rows[0];

	if (!product) {
		const pid = uuidv4();
		await pool.query(
			`INSERT INTO products (
				id, name, slug, sku, unit_price, alt_price, inventory, description,
				reorder_quantity, is_active, creator_id, warehouse_id, tenant_id,
				allows_fractional_qty, qty_step, min_order_qty, measurement_unit, is_taxable,
				created_at, updated_at
			) VALUES (
				$1, 'Smoke Weighted Rice', 'smoke-weighted-rice', $2, 10.00, NULL, 50,
				'smoke', 5, true, $3, $4, $5, true, 0.5, 0.5, 'kg', true, NOW(), NOW()
			)`,
			[pid, `SMOKE-${Date.now()}`, user.id, warehouseId, tenantId]
		);
		await pool.query(
			`INSERT INTO inventories (id, quantity_available, minimum_stock_level, product_id, warehouse_id, creator_id, tenant_id, created_at)
			 VALUES ($1, 50, 5, $2, $3, $4, $5, NOW())
			 ON CONFLICT DO NOTHING`,
			[uuidv4(), pid, warehouseId, user.id, tenantId]
		).catch(async () => {
			await pool.query(
				`INSERT INTO inventories (id, quantity_available, minimum_stock_level, product_id, warehouse_id, creator_id, tenant_id, created_at)
				 VALUES ($1, 50, 5, $2, $3, $4, $5, NOW())`,
				[uuidv4(), pid, warehouseId, user.id, tenantId]
			);
		});
		product = (
			await pool.query(
				`SELECT id, name, unit_price, alt_price, allows_fractional_qty, qty_step, min_order_qty, is_taxable
				 FROM products WHERE id = $1`,
				[pid]
			)
		).rows[0];
	}

	// Ensure inventory row
	const inv = await pool.query(
		`SELECT id, quantity_available FROM inventories WHERE tenant_id = $1 AND product_id = $2 AND warehouse_id = $3 LIMIT 1`,
		[tenantId, product.id, warehouseId]
	);
	if (!inv.rowCount) {
		await pool.query(
			`INSERT INTO inventories (id, quantity_available, minimum_stock_level, product_id, warehouse_id, creator_id, tenant_id, created_at)
			 VALUES ($1, 50, 5, $2, $3, $4, $5, NOW())`,
			[uuidv4(), product.id, warehouseId, user.id, tenantId]
		);
	} else if (Number(inv.rows[0].quantity_available) < 5) {
		await pool.query(`UPDATE inventories SET quantity_available = 50 WHERE id = $1`, [inv.rows[0].id]);
	}

	console.log("\n1) Tax math");
	try {
		const inclusive = computeSaleTax({
			lineTotal: 115,
			isTaxable: true,
			settings: { enabled: true, prices_include_tax: true, vat_rate: 15, nhil_rate: 2.5, getfund_rate: 2.5 },
		});
		assert.ok(inclusive.tax_amount > 0);
		ok(`inclusive tax_amount=${inclusive.tax_amount}`);
	} catch (e) {
		fail("tax math", e);
	}

	console.log("\n2) Tax settings");
	try {
		await upsertTenantTaxSettingsService(tenantId, {
			enabled: true,
			prices_include_tax: true,
			vat_rate: 15,
			nhil_rate: 2.5,
			getfund_rate: 2.5,
		});
		const settings = await getTenantTaxSettingsService(tenantId);
		assert.equal(settings.enabled, true);
		ok(`tax enabled vat=${settings.vat_rate}`);
	} catch (e) {
		fail("tax settings", e);
	}

	console.log("\n3) Slow-moving");
	try {
		const rows = await getSlowMovingInventoriesService(tenantId, { window_days: 30, max_sold: 999999 });
		assert.ok(Array.isArray(rows));
		ok(`slow-moving rows=${rows.length}`);
	} catch (e) {
		fail("slow-moving", e);
	}

	console.log("\n4) POS shift open → sale → close / Z");
	let shiftId = null;
	try {
		const existing = await getCurrentPosShiftService(tenantId, {
			warehouse_id: warehouseId,
			register_code: "W",
		});
		if (existing) {
			await closePosShiftService(user, existing.id, { closing_counted_cash: Number(existing.opening_float) || 0 });
			ok("closed leftover open shift");
		}
		const opened = await openPosShiftService(user, {
			warehouse_id: warehouseId,
			register_code: "W",
			opening_float: 50,
		});
		shiftId = opened.id;
		assert.equal(opened.status, "open");
		ok(`opened shift ${shiftId}`);

		const qty = product.allows_fractional_qty ? 1.5 : 1;
		const sale = await createSaleService({
			tenant_id: tenantId,
			creator_id: user.id,
			warehouse_id: warehouseId,
			invoice_number: `SMOKE-W-${Date.now()}`,
			register_code: "W",
			products: [
				{
					id: product.id,
					quantity: qty,
					unit_price: Number(product.unit_price),
					name: product.name,
				},
			],
			discount_amount: 0,
			payment_type: 1,
			payment_method: "cash",
			amount_tendered: 500,
			current_status: 1,
		});
		assert.ok(sale?.id);
		const saleRow = await pool.query(`SELECT pos_shift_id, tax_amount, total_amount FROM sales WHERE id = $1`, [
			sale.id,
		]);
		assert.equal(saleRow.rows[0].pos_shift_id, shiftId);
		ok(
			`sale ${sale.id} linked to shift; tax=${saleRow.rows[0].tax_amount} total=${saleRow.rows[0].total_amount}`
		);

		// Fractional rejection for non-fractional product
		await pool.query(
			`UPDATE products SET allows_fractional_qty = false, qty_step = 1, min_order_qty = 1 WHERE id = $1`,
			[product.id]
		);
		let rejected = false;
		try {
			await createSaleService({
				tenant_id: tenantId,
				creator_id: user.id,
				warehouse_id: warehouseId,
				invoice_number: `SMOKE-BAD-${Date.now()}`,
				register_code: "W",
				products: [{ id: product.id, quantity: 1.25, unit_price: Number(product.unit_price) }],
				discount_amount: 0,
				payment_type: 1,
				payment_method: "cash",
				amount_tendered: 500,
			});
		} catch (e) {
			rejected = /whole-number|quantity/i.test(String(e.message));
		}
		assert.ok(rejected, "expected fractional qty rejection");
		ok("rejects fractional qty when product disallows it");

		const closed = await closePosShiftService(user, shiftId, { closing_counted_cash: 80, notes: "smoke" });
		assert.equal(closed.shift.status, "closed");
		assert.ok(closed.expected_cash != null);
		assert.ok(closed.cash_variance != null);
		ok(
			`closed Z expected=${closed.expected_cash} counted=${closed.counted_cash} variance=${closed.cash_variance}`
		);

		const z = await getPosShiftZReportService(tenantId, shiftId);
		assert.ok(z.sale_count >= 1);
		ok(`z-report sale_count=${z.sale_count}`);
	} catch (e) {
		fail("shifts/sale", e);
	}

	console.log("\n5) Variants parent filter");
	try {
		const parentId = uuidv4();
		const childId = uuidv4();
		const skuP = `PAR-${Date.now()}`;
		const skuC = `CHD-${Date.now()}`;
		await pool.query(
			`INSERT INTO products (id, name, slug, sku, unit_price, inventory, is_active, creator_id, warehouse_id, tenant_id, created_at, updated_at)
			 VALUES ($1, 'Smoke Shirt Parent', 'smoke-shirt-parent', $2, 0, 0, true, $3, $4, $5, NOW(), NOW())`,
			[parentId, skuP, user.id, warehouseId, tenantId]
		);
		await pool.query(
			`INSERT INTO products (id, name, slug, sku, unit_price, inventory, is_active, creator_id, warehouse_id, tenant_id, parent_product_id, variant_label, created_at, updated_at)
			 VALUES ($1, 'Smoke Shirt M', 'smoke-shirt-m', $2, 40, 10, true, $3, $4, $5, $6, 'M', NOW(), NOW())`,
			[childId, skuC, user.id, warehouseId, tenantId, parentId]
		);
		const { getAllProductsService } = await import("../src/models/product.js");
		const list = await getAllProductsService(user, { pageType: "pos", limit: 500 });
		const items = Array.isArray(list) ? list : list?.items || list?.products || [];
		const hasParent = items.some((p) => String(p.id) === parentId);
		const hasChild = items.some((p) => String(p.id) === childId);
		assert.equal(hasParent, false, "parent with children should be hidden on POS");
		assert.equal(hasChild, true, "child variant should appear on POS");
		ok("POS list excludes parent, includes child");
	} catch (e) {
		fail("variants", e);
	}

	console.log("\n6) Purchase orders");
	try {
		let supplierId = (
			await pool.query(`SELECT id FROM suppliers WHERE tenant_id = $1 LIMIT 1`, [tenantId])
		).rows[0]?.id;
		if (!supplierId) {
			supplierId = uuidv4();
			await pool.query(
				`INSERT INTO suppliers (id, name, tenant_id, creator_id, created_at, updated_at)
				 VALUES ($1, 'Smoke Supplier', $2, $3, NOW(), NOW())`,
				[supplierId, tenantId, user.id]
			);
		}
		const po = await createPurchaseOrderService(user, {
			supplier_id: supplierId,
			warehouse_id: warehouseId,
			status: "ordered",
			lines: [{ product_id: product.id, qty_ordered: 2, unit_cost: 3 }],
		});
		assert.ok(po?.id);
		ok(`created PO ${po.id}`);

		const received = await receivePurchaseOrderService(user, po.id, {
			lines: [{ product_id: product.id, qty: 2 }],
			invoice_number: `PORCV-${Date.now()}`,
		});
		assert.ok(received?.purchase_id);
		const after = await getPurchaseOrderByIdService(tenantId, po.id);
		assert.ok(["partial", "received"].includes(after.status));
		ok(`received PO status=${after.status} purchase=${received.purchase_id}`);

		const listed = await listPurchaseOrdersService(user, {});
		assert.ok(Array.isArray(listed) && listed.length >= 1);
		ok(`list POs count=${listed.length}`);
	} catch (e) {
		fail("purchase orders", e);
	}

	console.log("\n7) Data backup export");
	try {
		const backup = await buildDataBackupService(tenantId);
		assert.ok(Array.isArray(backup.files) && backup.files.length >= 4);
		const names = backup.files.map((f) => f.filename).join(", ");
		ok(`backup files: ${names}`);
	} catch (e) {
		fail("data backup", e);
	}

	await pool.end();

	console.log("\n——");
	if (failures.length) {
		console.error(`FAILED ${failures.length} check(s):`);
		for (const f of failures) console.error(` - ${f}`);
		process.exit(1);
	}
	console.log("All smoke checks passed.");
}

main().catch(async (e) => {
	console.error(e);
	try {
		await pool.end();
	} catch {
		/* ignore */
	}
	process.exit(1);
});
