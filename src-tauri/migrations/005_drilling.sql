CREATE TABLE drill_phrases (
    id TEXT PRIMARY KEY NOT NULL,
    source_language TEXT NOT NULL REFERENCES study_languages(code),
    text TEXT NOT NULL CHECK(length(trim(text)) BETWEEN 1 AND 2000),
    topic TEXT NOT NULL DEFAULT '',
    grammar_section TEXT NOT NULL DEFAULT '',
    translation TEXT NOT NULL DEFAULT '',
    reading TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0)
);
CREATE INDEX drill_phrase_library ON drill_phrases(source_language, deleted_at, created_at);
CREATE TABLE drill_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    source_language TEXT NOT NULL REFERENCES study_languages(code),
    options_json TEXT NOT NULL,
    queue_json TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','completed','interrupted')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    finished_at TEXT,
    deleted_at TEXT,
    revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0)
);
CREATE UNIQUE INDEX one_active_drill ON drill_sessions(state) WHERE state = 'active' AND deleted_at IS NULL;
