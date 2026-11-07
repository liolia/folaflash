-- Optional classification: an unmarked card has no rows here. Multiple parts
-- of speech are allowed, e.g. "drink" as a noun and a verb.
CREATE TABLE card_parts_of_speech (
    id TEXT PRIMARY KEY NOT NULL,
    card_id TEXT NOT NULL REFERENCES cards(id),
    part_of_speech TEXT NOT NULL CHECK (length(trim(part_of_speech)) > 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0)
);

CREATE UNIQUE INDEX parts_of_speech_unique_active
    ON card_parts_of_speech(card_id, part_of_speech) WHERE deleted_at IS NULL;
CREATE INDEX parts_of_speech_filter
    ON card_parts_of_speech(part_of_speech, deleted_at, card_id);
