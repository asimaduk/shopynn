-- Idempotent commission → float transfers (unique key per tenant).

ALTER TABLE vas_wallet_ledger
    ADD COLUMN IF NOT EXISTS idempotency_key varchar(100);

CREATE UNIQUE INDEX IF NOT EXISTS idx_vas_wallet_ledger_tenant_idempotency
    ON vas_wallet_ledger (tenant_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
