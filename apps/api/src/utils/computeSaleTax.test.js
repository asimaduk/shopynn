import test from "node:test";
import assert from "node:assert/strict";
import { computeSaleTax } from "./computeSaleTax.js";

test("computeSaleTax returns zeros when disabled", () => {
	const snap = computeSaleTax({
		lineTotal: 115,
		isTaxable: true,
		settings: { enabled: false, prices_include_tax: true },
	});
	assert.equal(snap.tax_amount, 0);
	assert.equal(snap.subtotal_excl, 115);
});

test("computeSaleTax inclusive Ghana stack extracts levies", () => {
	const settings = {
		enabled: true,
		prices_include_tax: true,
		vat_rate: 15,
		nhil_rate: 2.5,
		getfund_rate: 2.5,
	};
	const snap = computeSaleTax({ lineTotal: 115, isTaxable: true, settings });
	assert.ok(snap.subtotal_excl > 0);
	assert.ok(snap.tax_amount > 0);
	assert.equal(snap.nhil > 0, true);
	assert.equal(snap.getfund > 0, true);
	assert.equal(snap.vat > 0, true);
	// Inclusive: excl + tax ≈ line (within rounding)
	assert.ok(Math.abs(snap.subtotal_excl + snap.tax_amount - 115) <= 0.05);
});

test("computeSaleTax exclusive adds levies on top", () => {
	const settings = {
		enabled: true,
		prices_include_tax: false,
		vat_rate: 15,
		nhil_rate: 2.5,
		getfund_rate: 2.5,
	};
	const snap = computeSaleTax({ lineTotal: 100, isTaxable: true, settings });
	assert.equal(snap.subtotal_excl, 100);
	assert.equal(snap.nhil, 2.5);
	assert.equal(snap.getfund, 2.5);
	assert.equal(snap.vat, 15.75);
	assert.equal(snap.tax_amount, 20.75);
});

test("computeSaleTax skips non-taxable lines", () => {
	const snap = computeSaleTax({
		lineTotal: 100,
		isTaxable: false,
		settings: { enabled: true, prices_include_tax: true },
	});
	assert.equal(snap.tax_amount, 0);
	assert.equal(snap.subtotal_excl, 100);
});
