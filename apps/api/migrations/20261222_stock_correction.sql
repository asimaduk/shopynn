-- Simple stock correction for every plan, including Free, Solo, and Starter.
-- Full stock counts and adjustment history stay on Business and Scale.

INSERT INTO permissions (id, code, name, description, created_at)
SELECT gen_random_uuid()::text, 'inventory.correct', 'Correct stock',
       'Set the counted quantity for one product', now()
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'inventory.correct');

INSERT INTO subscription_tier_features (id, tier_id, feature_code, created_at)
SELECT gen_random_uuid()::text, t.id, 'inventory.correct', now()
FROM subscription_tiers t
WHERE lower(t.code) IN ('free', 'solo', 'basic', 'standard', 'premium')
  AND NOT EXISTS (
    SELECT 1 FROM subscription_tier_features stf
    WHERE stf.tier_id = t.id AND lower(stf.feature_code) = 'inventory.correct'
  );

-- Managers and other stock editors can correct a quantity. Cashiers stay sell-only.
INSERT INTO role_permissions (id, role_id, permission_id)
SELECT gen_random_uuid()::text, r.id, p.id
FROM roles r
JOIN permissions p ON p.code = 'inventory.correct'
WHERE r.tenant_id IS NOT NULL
  AND lower(r.name) NOT IN ('cashier', 'customer', 'demo visitor')
  AND EXISTS (
    SELECT 1 FROM role_permissions rp
    JOIN permissions ep ON ep.id = rp.permission_id
    WHERE rp.role_id = r.id AND ep.code = 'products.update'
  )
  AND NOT EXISTS (
    SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );
