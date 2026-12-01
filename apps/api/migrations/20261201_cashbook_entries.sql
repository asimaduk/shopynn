-- Shop books Phase A: manual till/bank movements + purchase payment cash deltas.
-- IDs match existing tenants/warehouses/users (varchar(40)), not native uuid.
CREATE TABLE IF NOT EXISTS cashbook_entries (
    id varchar(40) PRIMARY KEY,
    tenant_id varchar(40) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    warehouse_id varchar(40) NULL REFERENCES warehouses(id) ON DELETE SET NULL,
    direction text NOT NULL CHECK (direction IN ('in', 'out')),
    amount numeric(12, 2) NOT NULL CHECK (amount > 0),
    method text NOT NULL CHECK (method IN ('cash', 'momo', 'bank', 'other')),
    entry_date date NOT NULL DEFAULT (CURRENT_DATE),
    note text NULL,
    source text NOT NULL CHECK (source IN ('manual', 'purchase_payment')),
    source_id text NULL,
    creator_id varchar(40) NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cashbook_entries_tenant_date_idx
    ON cashbook_entries (tenant_id, entry_date DESC);

CREATE INDEX IF NOT EXISTS cashbook_entries_tenant_method_idx
    ON cashbook_entries (tenant_id, method);

-- One cashbook row per purchase payment event (source_id is a unique event id).
CREATE UNIQUE INDEX IF NOT EXISTS cashbook_entries_purchase_payment_uidx
    ON cashbook_entries (tenant_id, source, source_id)
    WHERE source = 'purchase_payment' AND source_id IS NOT NULL;

COMMENT ON TABLE cashbook_entries IS 'Manual cash/MoMo/bank movements and purchase payment deltas for the shop cashbook';
