-- vas.wallet.credit is platform-ops only (approve float deposits / commission payouts / SUCCESS refunds).
-- Strip it from tenant Super Admin role_permissions if it was granted via earlier VAS seed joins.

DELETE FROM role_permissions rp
USING roles r, permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND p.code = 'vas.wallet.credit'
  AND r.tenant_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1
      FROM role_permissions x
      JOIN permissions tp ON tp.id = x.permission_id
      WHERE x.role_id = r.id
        AND tp.code = 'tenants.directory.view'
  );
