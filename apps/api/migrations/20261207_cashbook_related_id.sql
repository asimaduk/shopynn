-- Link purchase payment cashbook rows to the purchase they belong to.
ALTER TABLE cashbook_entries
    ADD COLUMN IF NOT EXISTS related_id varchar(40) NULL;

CREATE INDEX IF NOT EXISTS cashbook_entries_tenant_related_idx
    ON cashbook_entries (tenant_id, related_id)
    WHERE related_id IS NOT NULL;

-- Backfill from legacy notes that embedded purchase:<uuid>.
UPDATE cashbook_entries
SET related_id = substring(note FROM 'purchase:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})')
WHERE source = 'purchase_payment'
  AND related_id IS NULL
  AND note ~* 'purchase:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

COMMENT ON COLUMN cashbook_entries.related_id IS 'For purchase_payment: purchase id used for cashbook deep-links';
