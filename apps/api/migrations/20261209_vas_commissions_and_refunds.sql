-- VAS commission balance, withdrawals, SUCCESS refunds, face-amount float debit.

ALTER TABLE vas_wallets
    ADD COLUMN IF NOT EXISTS commission_balance numeric(12, 2) NOT NULL DEFAULT 0.00;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'vas_wallets_commission_balance_nonneg'
    ) THEN
        ALTER TABLE vas_wallets
            ADD CONSTRAINT vas_wallets_commission_balance_nonneg CHECK (commission_balance >= 0);
    END IF;
END $$;

-- What was actually taken from float at vend time (NULL = legacy net_debit refunds).
ALTER TABLE vas_transactions
    ADD COLUMN IF NOT EXISTS float_debit_amount numeric(12, 2);

ALTER TABLE vas_transactions
    ADD COLUMN IF NOT EXISTS refunded_at timestamp,
    ADD COLUMN IF NOT EXISTS refunded_by varchar(40) REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS refund_note text;

ALTER TABLE vas_transactions DROP CONSTRAINT IF EXISTS vas_transactions_status_check;
ALTER TABLE vas_transactions
    ADD CONSTRAINT vas_transactions_status_check
    CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED'));

ALTER TABLE vas_wallet_ledger DROP CONSTRAINT IF EXISTS vas_wallet_ledger_entry_type_check;
ALTER TABLE vas_wallet_ledger
    ADD CONSTRAINT vas_wallet_ledger_entry_type_check
    CHECK (entry_type IN (
        'DEPOSIT',
        'VEND_DEBIT',
        'REFUND',
        'ADJUSTMENT',
        'COMMISSION_ACCRUAL',
        'COMMISSION_TO_FLOAT',
        'COMMISSION_WITHDRAW',
        'COMMISSION_CLAWBACK'
    ));

ALTER TABLE vas_wallet_ledger
    ADD COLUMN IF NOT EXISTS commission_withdrawal_id varchar(40);

CREATE TABLE IF NOT EXISTS vas_commission_withdrawals (
    id varchar(40) PRIMARY KEY,
    tenant_id varchar(40) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    amount numeric(12, 2) NOT NULL,
    currency varchar(8) NOT NULL DEFAULT 'GHS',
    status varchar(20) NOT NULL DEFAULT 'PENDING',
    note text,
    payout_hint text,
    requested_by varchar(40) REFERENCES users(id) ON DELETE SET NULL,
    reviewed_by varchar(40) REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at timestamp,
    review_note text,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT vas_commission_withdrawals_status_check
        CHECK (status IN ('PENDING', 'PAID', 'REJECTED')),
    CONSTRAINT vas_commission_withdrawals_amount_pos CHECK (amount > 0)
);

CREATE INDEX IF NOT EXISTS idx_vas_commission_withdrawals_tenant_created
    ON vas_commission_withdrawals (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vas_commission_withdrawals_status
    ON vas_commission_withdrawals (status, created_at DESC);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'vas_wallet_ledger_commission_withdrawal_fk'
    ) THEN
        ALTER TABLE vas_wallet_ledger
            ADD CONSTRAINT vas_wallet_ledger_commission_withdrawal_fk
            FOREIGN KEY (commission_withdrawal_id) REFERENCES vas_commission_withdrawals(id) ON DELETE SET NULL;
    END IF;
END $$;

INSERT INTO permissions (id, code, name, description, created_at)
SELECT gen_random_uuid()::text, v.code, v.name, v.description, now()
FROM (VALUES
    ('vas.commission.withdraw', 'Withdraw VAS commission', 'Request payout of VAS commission earnings'),
    ('vas.commission.to_float', 'VAS commission to float', 'Move VAS commission earnings into float wallet')
) AS v(code, name, description)
WHERE NOT EXISTS (SELECT 1 FROM permissions p WHERE lower(p.code) = lower(v.code));

-- Shop roles that already have wallet deposit can move/withdraw commission.
INSERT INTO role_permissions (id, role_id, permission_id)
SELECT gen_random_uuid()::text, rp.role_id, p.id
FROM role_permissions rp
INNER JOIN permissions pv ON pv.id = rp.permission_id AND pv.code = 'vas.wallet.deposit'
CROSS JOIN permissions p
WHERE p.code IN ('vas.commission.withdraw', 'vas.commission.to_float')
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions x WHERE x.role_id = rp.role_id AND x.permission_id = p.id
  );

INSERT INTO subscription_tier_features (id, tier_id, feature_code, created_at)
SELECT gen_random_uuid()::text, t.id, v.feature_code, now()
FROM subscription_tiers t
CROSS JOIN (VALUES
    ('vas.commission.withdraw'),
    ('vas.commission.to_float')
) AS v(feature_code)
WHERE lower(t.code) IN ('basic', 'standard', 'premium')
  AND NOT EXISTS (
      SELECT 1 FROM subscription_tier_features stf
      WHERE stf.tier_id = t.id AND lower(stf.feature_code) = lower(v.feature_code)
  );
