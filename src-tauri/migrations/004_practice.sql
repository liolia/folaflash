-- Freeze the question and accepted variants for the duration of a session.
ALTER TABLE practice_sessions ADD COLUMN queue_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(queue_json));

CREATE UNIQUE INDEX one_active_practice ON practice_sessions(state)
    WHERE state = 'active' AND deleted_at IS NULL;
CREATE INDEX practice_activity ON practice_sessions(created_at, deleted_at);
