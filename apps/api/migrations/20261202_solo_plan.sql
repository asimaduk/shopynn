-- Solo: one branch, one user, same till as Starter. GHS 99/month.
-- subscription_type 5 (existing 1–4 stay unchanged).

INSERT INTO subscription_tiers (id, code, name, description, created_at, updated_at)
SELECT gen_random_uuid()::text, 'solo', 'Solo', 'One branch, one user', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM subscription_tiers WHERE lower(code) = 'solo');

INSERT INTO subscription_tier_features (id, tier_id, feature_code, created_at)
SELECT gen_random_uuid()::text, solo.id, stf.feature_code, now()
FROM subscription_tiers solo
JOIN subscription_tiers basic ON lower(basic.code) = 'basic'
JOIN subscription_tier_features stf ON stf.tier_id = basic.id
WHERE lower(solo.code) = 'solo'
  AND NOT EXISTS (
    SELECT 1
    FROM subscription_tier_features existing
    WHERE existing.tier_id = solo.id
      AND lower(existing.feature_code) = lower(stf.feature_code)
  );

INSERT INTO billing_catalog_items (
    id, code, item_type, plan_tier, label, description, amount_ghs,
    commission_eligible, is_active, sort_order, created_at, updated_at
)
SELECT gen_random_uuid()::text, 'plan_solo_monthly', 'subscription_monthly', 'solo',
       'Solo monthly', 'Monthly subscription', 99,
       'subscription_residual_10', true, 5, now(), now()
WHERE NOT EXISTS (SELECT 1 FROM billing_catalog_items WHERE code = 'plan_solo_monthly');

INSERT INTO billing_catalog_items (
    id, code, item_type, plan_tier, label, description, amount_ghs,
    commission_eligible, is_active, sort_order, created_at, updated_at
)
SELECT gen_random_uuid()::text, 'onboarding_solo', 'onboarding', 'solo',
       'Solo assisted go-live',
       'Setup and training, including product import and opening stock, for a one-person shop.',
       500, 'onboarding_15', true, 6, now(), now()
WHERE NOT EXISTS (SELECT 1 FROM billing_catalog_items WHERE code = 'onboarding_solo');
