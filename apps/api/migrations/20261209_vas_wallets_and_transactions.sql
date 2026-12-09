-- Hubtel VAS: per-tenant wallets, ledger, transactions, deposit requests, permissions & plan features.

CREATE TABLE IF NOT EXISTS vas_wallets (
    id varchar(40) PRIMARY KEY,
    tenant_id varchar(40) NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
    balance numeric(12, 2) NOT NULL DEFAULT 0.00,
    currency varchar(8) NOT NULL DEFAULT 'GHS',
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT vas_wallets_balance_nonneg CHECK (balance >= 0)
);

CREATE TABLE IF NOT EXISTS vas_transactions (
    id varchar(40) PRIMARY KEY,
    tenant_id varchar(40) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    client_reference varchar(80) NOT NULL UNIQUE,
    hubtel_transaction_id varchar(80),
    service_code varchar(40) NOT NULL,
    destination varchar(80) NOT NULL,
    customer_name varchar(200),
    amount numeric(12, 2) NOT NULL,
    commission_amount numeric(12, 2) NOT NULL DEFAULT 0,
    net_debit numeric(12, 2) NOT NULL,
    bundle_code varchar(80),
    bundle_display varchar(200),
    token varchar(80),
    status varchar(20) NOT NULL DEFAULT 'PENDING',
    created_by varchar(40) REFERENCES users(id) ON DELETE SET NULL,
    raw_purchase_response jsonb,
    raw_callback_payload jsonb,
    raw_status_payload jsonb,
    failure_message text,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT vas_transactions_status_check
        CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED')),
    CONSTRAINT vas_transactions_amount_pos CHECK (amount > 0),
    CONSTRAINT vas_transactions_net_debit_pos CHECK (net_debit >= 0)
);

CREATE INDEX IF NOT EXISTS idx_vas_transactions_tenant_created
    ON vas_transactions (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vas_transactions_tenant_status
    ON vas_transactions (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vas_transactions_pending_age
    ON vas_transactions (status, created_at)
    WHERE status = 'PENDING';

CREATE TABLE IF NOT EXISTS vas_wallet_ledger (
    id varchar(40) PRIMARY KEY,
    wallet_id varchar(40) NOT NULL REFERENCES vas_wallets(id) ON DELETE CASCADE,
    tenant_id varchar(40) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    transaction_id varchar(40) REFERENCES vas_transactions(id) ON DELETE SET NULL,
    deposit_request_id varchar(40),
    entry_type varchar(20) NOT NULL,
    amount numeric(12, 2) NOT NULL,
    balance_before numeric(12, 2) NOT NULL,
    balance_after numeric(12, 2) NOT NULL,
    note text,
    created_by varchar(40) REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT vas_wallet_ledger_entry_type_check
        CHECK (entry_type IN ('DEPOSIT', 'VEND_DEBIT', 'REFUND', 'ADJUSTMENT'))
);

CREATE INDEX IF NOT EXISTS idx_vas_wallet_ledger_wallet_created
    ON vas_wallet_ledger (wallet_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vas_wallet_ledger_tenant_created
    ON vas_wallet_ledger (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS vas_deposit_requests (
    id varchar(40) PRIMARY KEY,
    tenant_id varchar(40) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    amount numeric(12, 2) NOT NULL,
    currency varchar(8) NOT NULL DEFAULT 'GHS',
    status varchar(20) NOT NULL DEFAULT 'PENDING',
    note text,
    payment_reference varchar(120),
    requested_by varchar(40) REFERENCES users(id) ON DELETE SET NULL,
    reviewed_by varchar(40) REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at timestamp,
    review_note text,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT vas_deposit_requests_status_check
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    CONSTRAINT vas_deposit_requests_amount_pos CHECK (amount > 0)
);

CREATE INDEX IF NOT EXISTS idx_vas_deposit_requests_tenant_created
    ON vas_deposit_requests (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vas_deposit_requests_status
    ON vas_deposit_requests (status, created_at DESC);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'vas_wallet_ledger_deposit_request_fk'
    ) THEN
        ALTER TABLE vas_wallet_ledger
            ADD CONSTRAINT vas_wallet_ledger_deposit_request_fk
            FOREIGN KEY (deposit_request_id) REFERENCES vas_deposit_requests(id) ON DELETE SET NULL;
    END IF;
END $$;

INSERT INTO permissions (id, code, name, description, created_at)
SELECT gen_random_uuid()::text, v.code, v.name, v.description, now()
FROM (VALUES
    ('vas.vend', 'Vend VAS', 'Sell airtime, data, ECG, TV and utility top-ups via Quick Vend'),
    ('vas.wallet.view', 'View VAS wallet', 'View VAS float balance, ledger and transactions'),
    ('vas.wallet.deposit', 'Request VAS deposit', 'Request a VAS wallet top-up'),
    ('vas.wallet.credit', 'Credit VAS wallet', 'Approve deposits and credit shop VAS wallets (platform)')
) AS v(code, name, description)
WHERE NOT EXISTS (SELECT 1 FROM permissions p WHERE lower(p.code) = lower(v.code));

-- Shop roles that already sell can vend and view/request wallet top-ups.
INSERT INTO role_permissions (id, role_id, permission_id)
SELECT gen_random_uuid()::text, r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN ('vas.vend', 'vas.wallet.view', 'vas.wallet.deposit')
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

-- Platform admins who manage tenants can credit wallets.
INSERT INTO role_permissions (id, role_id, permission_id)
SELECT gen_random_uuid()::text, rp.role_id, p.id
FROM role_permissions rp
INNER JOIN permissions pv ON pv.id = rp.permission_id AND pv.code = 'tenants.directory.view'
CROSS JOIN permissions p
WHERE p.code = 'vas.wallet.credit'
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions x WHERE x.role_id = rp.role_id AND x.permission_id = p.id
  );

-- Plan feature: Basic / Standard / Premium (not Free or Solo).
INSERT INTO subscription_tier_features (id, tier_id, feature_code, created_at)
SELECT gen_random_uuid()::text, t.id, 'vas.vend', now()
FROM subscription_tiers t
WHERE lower(t.code) IN ('basic', 'standard', 'premium')
  AND NOT EXISTS (
      SELECT 1 FROM subscription_tier_features stf
      WHERE stf.tier_id = t.id AND lower(stf.feature_code) = 'vas.vend'
  );

INSERT INTO subscription_tier_features (id, tier_id, feature_code, created_at)
SELECT gen_random_uuid()::text, t.id, 'vas.wallet.view', now()
FROM subscription_tiers t
WHERE lower(t.code) IN ('basic', 'standard', 'premium')
  AND NOT EXISTS (
      SELECT 1 FROM subscription_tier_features stf
      WHERE stf.tier_id = t.id AND lower(stf.feature_code) = 'vas.wallet.view'
  );

INSERT INTO subscription_tier_features (id, tier_id, feature_code, created_at)
SELECT gen_random_uuid()::text, t.id, 'vas.wallet.deposit', now()
FROM subscription_tiers t
WHERE lower(t.code) IN ('basic', 'standard', 'premium')
  AND NOT EXISTS (
      SELECT 1 FROM subscription_tier_features stf
      WHERE stf.tier_id = t.id AND lower(stf.feature_code) = 'vas.wallet.deposit'
  );
