-- Platform-wide in-app announcements (banner + critical login modal).

CREATE TABLE IF NOT EXISTS platform_announcements (
    id varchar(40) PRIMARY KEY,
    title text NOT NULL,
    body text,
    severity text NOT NULL DEFAULT 'info',
    status text NOT NULL DEFAULT 'draft',
    cta_label text,
    cta_url text,
    web_image_key text,
    mobile_image_key text,
    dismissible boolean NOT NULL DEFAULT true,
    starts_at timestamp NOT NULL DEFAULT now(),
    ends_at timestamp,
    published_at timestamp,
    created_by varchar(40) REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT platform_announcements_severity_chk
        CHECK (severity IN ('info', 'critical')),
    CONSTRAINT platform_announcements_status_chk
        CHECK (status IN ('draft', 'published', 'archived'))
);

CREATE INDEX IF NOT EXISTS idx_platform_announcements_active
    ON platform_announcements (status, starts_at, ends_at);

CREATE INDEX IF NOT EXISTS idx_platform_announcements_published
    ON platform_announcements (published_at DESC NULLS LAST);
