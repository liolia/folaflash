CREATE TABLE study_languages (
    code TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
    name_key TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT 'ltr' CHECK (direction IN ('ltr', 'rtl')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0)
);

CREATE UNIQUE INDEX languages_unique_name ON study_languages(name_key) WHERE deleted_at IS NULL;

INSERT INTO study_languages (code, name, name_key, direction, created_at, updated_at) VALUES
    ('en', 'Английский', 'английский', 'ltr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    ('zh', 'Китайский', 'китайский', 'ltr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

-- Preserve any language already present in a local card library.
INSERT OR IGNORE INTO study_languages (code, name, name_key, direction, created_at, updated_at)
SELECT DISTINCT source_language, source_language, source_language, 'ltr',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM cards WHERE deleted_at IS NULL;

-- Local copies stay with the SQLite database. No remote image storage in MVP.
ALTER TABLE card_assets ADD COLUMN image_data TEXT;
