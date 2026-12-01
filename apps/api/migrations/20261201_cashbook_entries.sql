-- Shop books Phase A: manual till/bank movements + purchase payment cash deltas.
CREATE TABLE IF NOT EXISTS cashbook_entries (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    warehouse_id uuid NULL REFERENCES warehouses(id) ON DELETE SET NULL,
    direction text NOT NULL CHECK (direction IN ('in', 'out')),
    amount numeric(12, 2) NOT NULL CHECK (amount > 0),
    method text NOT NULL CHECK (method IN ('cash', 'momo', 'bank', 'other')),
    entry_date date NOT NULL DEFAULT (CURRENT_DATE),
    note text NULL,
    source text NOT NULL CHECK (source IN ('manual', 'purchase_payment')),
    source_id text NULL,
    creator_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cashbook_entries_tenant_date_idx
    ON cashbook_entries (tenant_id, entry_date DESC);

CREATE INDEX IF NOT EXISTS cashbook_entries_tenant_method_idx
    ON cashbook_entries (tenant_id, method);

-- One cashbook row per purchase payment "state" (amount_paid after the event).
CREATE UNIQUE INDEX IF NOT EXISTS cashbook_entries_purchase_payment_uidx
    ON cashbook_entries (tenant_id, source, source_id)
    WHERE source = 'purchase_payment' AND source_id IS NOT NULL;

COMMENT ON TABLE cashbook_entries IS 'Manual cash/MoMo/bank movements and purchase payment deltas for the shop cashbook';
