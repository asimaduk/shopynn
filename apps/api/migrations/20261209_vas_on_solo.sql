-- Quick Vend / VAS float on Solo (paid single-branch till). Free stays excluded.

INSERT INTO subscription_tier_features (id, tier_id, feature_code, created_at)
SELECT gen_random_uuid()::text, t.id, v.feature_code, now()
FROM subscription_tiers t
CROSS JOIN (VALUES
    ('vas.vend'),
    ('vas.wallet.view'),
    ('vas.wallet.deposit'),
    ('vas.commission.withdraw'),
    ('vas.commission.to_float')
) AS v(feature_code)
WHERE lower(t.code) = 'solo'
  AND NOT EXISTS (
      SELECT 1 FROM subscription_tier_features stf
      WHERE stf.tier_id = t.id AND lower(stf.feature_code) = lower(v.feature_code)
  );
