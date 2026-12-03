-- Shop-owned expense categories. Expenses point at a row so web and mobile share one list.
CREATE TABLE IF NOT EXISTS expense_categories (
    id varchar(40) PRIMARY KEY,
    tenant_id varchar(40) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name varchar(70) NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    sort_order integer NOT NULL DEFAULT 200,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT expense_categories_name_not_blank CHECK (length(btrim(name)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS expense_categories_tenant_name_uidx
    ON expense_categories (tenant_id, lower(btrim(name)));

ALTER TABLE expenses
    ADD COLUMN IF NOT EXISTS expense_category_id varchar(40) REFERENCES expense_categories(id);

CREATE INDEX IF NOT EXISTS expenses_expense_category_id_idx
    ON expenses (expense_category_id);

-- Starter set, same on web and mobile. Existing free-text names are added after this.
INSERT INTO expense_categories (id, tenant_id, name, is_active, sort_order)
SELECT gen_random_uuid()::text, t.id, d.name, true, d.sort_order
FROM tenants t
CROSS JOIN (
    VALUES
        ('General', 10),
        ('Transport', 20),
        ('Utilities', 30),
        ('Rent', 40),
        ('Salaries', 50),
        ('Supplies', 60),
        ('Maintenance', 70),
        ('Logistics', 80),
        ('Welfare', 90),
        ('Taxes & Levies', 100),
        ('Marketing', 110),
        ('Other', 120)
) AS d(name, sort_order)
WHERE NOT EXISTS (
    SELECT 1 FROM expense_categories ec
    WHERE ec.tenant_id = t.id AND lower(btrim(ec.name)) = lower(btrim(d.name))
);

INSERT INTO expense_categories (id, tenant_id, name, is_active, sort_order)
SELECT gen_random_uuid()::text, grouped.tenant_id, grouped.name, true, 200
FROM (
    SELECT e.tenant_id, MIN(btrim(e.category)) AS name
    FROM expenses e
    WHERE e.tenant_id IS NOT NULL
      AND NULLIF(btrim(e.category), '') IS NOT NULL
    GROUP BY e.tenant_id, lower(btrim(e.category))
) AS grouped
WHERE NOT EXISTS (
    SELECT 1 FROM expense_categories ec
    WHERE ec.tenant_id = grouped.tenant_id
      AND lower(btrim(ec.name)) = lower(btrim(grouped.name))
);

UPDATE expenses e
SET expense_category_id = ec.id,
    category = ec.name
FROM expense_categories ec
WHERE e.tenant_id = ec.tenant_id
  AND lower(btrim(COALESCE(e.category, ''))) = lower(btrim(ec.name))
  AND (e.expense_category_id IS DISTINCT FROM ec.id OR e.category IS DISTINCT FROM ec.name);
