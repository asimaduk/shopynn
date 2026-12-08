-- POS shifts (open/close + Z-report) and Ghana tax settings foundations.

CREATE TABLE IF NOT EXISTS pos_shifts (
    id varchar(40) PRIMARY KEY,
    tenant_id varchar(40) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    warehouse_id varchar(40) NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
    register_code varchar(16) NOT NULL DEFAULT 'W',
    opened_by varchar(40) NULL REFERENCES users(id) ON DELETE SET NULL,
    closed_by varchar(40) NULL REFERENCES users(id) ON DELETE SET NULL,
    opened_at timestamptz NOT NULL DEFAULT now(),
    closed_at timestamptz NULL,
    opening_float numeric(12, 2) NOT NULL DEFAULT 0 CHECK (opening_float >= 0),
    closing_counted_cash numeric(12, 2) NULL CHECK (closing_counted_cash IS NULL OR closing_counted_cash >= 0),
    expected_cash numeric(12, 2) NULL,
    cash_variance numeric(12, 2) NULL,
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    notes text NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS pos_shifts_one_open_per_register_uidx
    ON pos_shifts (tenant_id, warehouse_id, register_code)
    WHERE status = 'open';

CREATE INDEX IF NOT EXISTS pos_shifts_tenant_opened_idx
    ON pos_shifts (tenant_id, opened_at DESC);

ALTER TABLE sales
    ADD COLUMN IF NOT EXISTS pos_shift_id varchar(40) NULL REFERENCES pos_shifts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS sales_pos_shift_id_idx ON sales (pos_shift_id);

CREATE TABLE IF NOT EXISTS tenant_tax_settings (
    tenant_id varchar(40) PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    enabled boolean NOT NULL DEFAULT false,
    prices_include_tax boolean NOT NULL DEFAULT true,
    vat_rate numeric(8, 4) NOT NULL DEFAULT 15,
    nhil_rate numeric(8, 4) NOT NULL DEFAULT 2.5,
    getfund_rate numeric(8, 4) NOT NULL DEFAULT 2.5,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE products
    ADD COLUMN IF NOT EXISTS is_taxable boolean NOT NULL DEFAULT true;

ALTER TABLE products
    ADD COLUMN IF NOT EXISTS parent_product_id varchar(40) NULL REFERENCES products(id) ON DELETE SET NULL;

ALTER TABLE products
    ADD COLUMN IF NOT EXISTS variant_label varchar(120) NULL;

CREATE INDEX IF NOT EXISTS products_parent_product_id_idx
    ON products (tenant_id, parent_product_id);

ALTER TABLE sales
    ADD COLUMN IF NOT EXISTS tax_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE sales
    ADD COLUMN IF NOT EXISTS prices_include_tax boolean NOT NULL DEFAULT true;

ALTER TABLE sales
    ADD COLUMN IF NOT EXISTS subtotal_excl_tax numeric(12, 2) NULL;

ALTER TABLE sales
    ADD COLUMN IF NOT EXISTS vat_amount numeric(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE sales
    ADD COLUMN IF NOT EXISTS nhil_amount numeric(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE sales
    ADD COLUMN IF NOT EXISTS getfund_amount numeric(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE sales
    ADD COLUMN IF NOT EXISTS tax_amount numeric(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE saledetails
    ADD COLUMN IF NOT EXISTS is_taxable boolean NOT NULL DEFAULT true;

ALTER TABLE saledetails
    ADD COLUMN IF NOT EXISTS tax_amount numeric(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE saledetails
    ADD COLUMN IF NOT EXISTS vat_amount numeric(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE saledetails
    ADD COLUMN IF NOT EXISTS nhil_amount numeric(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE saledetails
    ADD COLUMN IF NOT EXISTS getfund_amount numeric(12, 2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS purchase_orders (
    id varchar(40) PRIMARY KEY,
    tenant_id varchar(40) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    supplier_id varchar(40) NULL REFERENCES suppliers(id) ON DELETE SET NULL,
    warehouse_id varchar(40) NULL REFERENCES warehouses(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'ordered', 'partial', 'received', 'cancelled')),
    expected_date date NULL,
    notes text NULL,
    purchase_id varchar(40) NULL,
    creator_id varchar(40) NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS purchase_orders_tenant_created_idx
    ON purchase_orders (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS purchase_order_lines (
    id varchar(40) PRIMARY KEY,
    purchase_order_id varchar(40) NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    tenant_id varchar(40) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    product_id varchar(40) NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    qty_ordered numeric(12, 3) NOT NULL CHECK (qty_ordered > 0),
    qty_received numeric(12, 3) NOT NULL DEFAULT 0 CHECK (qty_received >= 0),
    unit_cost numeric(12, 2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS purchase_order_lines_po_idx
    ON purchase_order_lines (purchase_order_id);

INSERT INTO permissions (id, code, name, description, created_at)
SELECT gen_random_uuid()::text, v.code, v.name, v.description, now()
FROM (VALUES
    ('pos_shifts.view', 'View POS shifts', 'View open/closed till shifts and Z-reports'),
    ('pos_shifts.open', 'Open POS shift', 'Open a till shift with opening float'),
    ('pos_shifts.close', 'Close POS shift', 'Close a till shift and record counted cash')
) AS v(code, name, description)
WHERE NOT EXISTS (SELECT 1 FROM permissions p WHERE p.code = v.code);

-- Grant shift permissions to non-cashier shop roles that already sell.
INSERT INTO role_permissions (id, role_id, permission_id)
SELECT gen_random_uuid()::text, r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN ('pos_shifts.view', 'pos_shifts.open', 'pos_shifts.close')
WHERE r.tenant_id IS NOT NULL
  AND lower(r.name) NOT IN ('customer', 'super admin')
  AND EXISTS (
    SELECT 1 FROM role_permissions rp
    JOIN permissions sp ON sp.id = rp.permission_id
    WHERE rp.role_id = r.id AND sp.code = 'sales.create'
  )
  AND NOT EXISTS (
    SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );
