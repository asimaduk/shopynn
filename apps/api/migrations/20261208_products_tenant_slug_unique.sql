-- Require unique product slugs per tenant. Backfill blanks and dedupe collisions first.

-- Normalize empty / whitespace-only slugs to NULL so we can rebuild them.
UPDATE products
SET slug = NULL
WHERE slug IS NOT NULL AND btrim(slug) = '';

-- Slugify from name when missing (simple SQL approximation of kebab-case).
UPDATE products p
SET slug = left(
    trim(both '-' FROM regexp_replace(lower(regexp_replace(coalesce(p.name, 'product'), '[^a-zA-Z0-9]+', '-', 'g')), '-+', '-', 'g')),
    160
)
WHERE p.slug IS NULL OR btrim(p.slug) = '';

-- Any still-empty slug after name slugify gets a stable fallback.
UPDATE products
SET slug = 'product-' || replace(id::text, '-', '')
WHERE slug IS NULL OR btrim(slug) = '';

-- Dedupe (tenant_id, slug) collisions by appending a short id suffix to all but the oldest row.
WITH ranked AS (
    SELECT
        id,
        tenant_id,
        slug,
        ROW_NUMBER() OVER (
            PARTITION BY tenant_id, lower(slug)
            ORDER BY created_at ASC NULLS LAST, id ASC
        ) AS rn
    FROM products
    WHERE slug IS NOT NULL AND btrim(slug) <> ''
)
UPDATE products p
SET slug = left(p.slug, 160) || '-' || substr(replace(p.id::text, '-', ''), 1, 8)
FROM ranked r
WHERE p.id = r.id
  AND r.rn > 1;

ALTER TABLE products
    ALTER COLUMN slug SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS products_tenant_slug_unique
    ON products (tenant_id, lower(slug));
