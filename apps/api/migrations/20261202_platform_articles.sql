-- Platform-wide articles (changelogs, guides, product updates) that announcements can link to.

CREATE TABLE IF NOT EXISTS platform_articles (
    id varchar(40) PRIMARY KEY,
    slug varchar(160) NOT NULL UNIQUE,
    title text NOT NULL,
    summary text,
    body text NOT NULL,
    cover_image_key text,
    status text NOT NULL DEFAULT 'draft',
    published_at timestamp,
    created_by varchar(40) REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT platform_articles_status_chk
        CHECK (status IN ('draft', 'published', 'archived'))
);

CREATE INDEX IF NOT EXISTS idx_platform_articles_status_published
    ON platform_articles (status, published_at DESC NULLS LAST);
