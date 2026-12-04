-- Keep historical migrations and their checksums unchanged. They seed en/zh;
-- remove those defaults only from a pristine, never-used installation.
-- Any saved content (including tombstones/history), explicit language choice,
-- custom language or changed default preserves the entire existing library.
DELETE FROM study_languages
WHERE code IN ('en', 'zh')
  AND NOT EXISTS (SELECT 1 FROM cards)
  AND NOT EXISTS (SELECT 1 FROM practice_sessions)
  AND NOT EXISTS (SELECT 1 FROM drill_phrases)
  AND NOT EXISTS (SELECT 1 FROM drill_sessions)
  AND NOT EXISTS (
    SELECT 1 FROM settings WHERE NOT (
      (key = 'sessionSize' AND value = '20') OR
      (key = 'showImages' AND value = 'false') OR
      (key = 'chinesePrompt' AND value = 'both')
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM study_languages WHERE NOT (
      direction = 'ltr' AND revision = 1 AND deleted_at IS NULL AND (
        (code = 'en' AND name = 'Английский' AND name_key = 'английский') OR
        (code = 'zh' AND name = 'Китайский' AND name_key = 'китайский')
      )
    )
  );
