-- Tags belong to the parent record: revision guards and future sync include them
-- with the card/phrase. Existing libraries and session snapshots remain valid.
ALTER TABLE cards ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]'
    CHECK(json_valid(tags_json) AND json_type(tags_json) = 'array');
ALTER TABLE drill_phrases ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]'
    CHECK(json_valid(tags_json) AND json_type(tags_json) = 'array');
