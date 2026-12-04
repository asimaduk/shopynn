-- Plan caps: Solo 1 branch / 2 users, Starter 2 / 5, Business 5 / 15, Scale 10 / 30.
-- A second Starter branch needs multi-store access and stock transfers.
-- Solo stays a single branch, so these features are added to basic only.

INSERT INTO subscription_tier_features (id, tier_id, feature_code, created_at)
SELECT gen_random_uuid()::text, t.id, f.code, now()
FROM subscription_tiers t
CROSS JOIN (
    VALUES
        ('stores.multi_access'),
        ('transfers.view'),
        ('transfers.details.view'),
        ('transfers.create'),
        ('transfers.receive')
) AS f(code)
WHERE lower(t.code) = 'basic'
  AND NOT EXISTS (
      SELECT 1 FROM subscription_tier_features stf
      WHERE stf.tier_id = t.id AND lower(stf.feature_code) = f.code
  );

-- Solo stays one branch. Drop these if a later Starter copy already landed them.
DELETE FROM subscription_tier_features stf
USING subscription_tiers t
WHERE stf.tier_id = t.id
  AND lower(t.code) IN ('solo', 'free')
  AND lower(stf.feature_code) IN (
      'stores.multi_access',
      'transfers.view',
      'transfers.details.view',
      'transfers.create',
      'transfers.receive'
  );
