-- Ops engagement: inactive-shop outreach notes + lifecycle nudge idempotency.

CREATE TABLE IF NOT EXISTS tenant_engagement_notes (
    id varchar(40) PRIMARY KEY,
    tenant_id varchar(40) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    reason_tag text NOT NULL,
    note text,
    contact_channel text,
    contacted_at timestamp NOT NULL DEFAULT now(),
    created_by varchar(40) REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenant_engagement_notes_tenant_created
    ON tenant_engagement_notes (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tenant_engagement_notes_tag
    ON tenant_engagement_notes (reason_tag);

CREATE TABLE IF NOT EXISTS tenant_lifecycle_messages (
    id varchar(40) PRIMARY KEY,
    tenant_id varchar(40) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    message_type text NOT NULL,
    reference_key text NOT NULL,
    channel text NOT NULL DEFAULT 'email',
    sent_to text,
    sent_at timestamp NOT NULL DEFAULT now(),
    meta jsonb,
    UNIQUE (tenant_id, message_type, reference_key)
);

CREATE INDEX IF NOT EXISTS idx_tenant_lifecycle_messages_type_sent
    ON tenant_lifecycle_messages (message_type, sent_at DESC);
