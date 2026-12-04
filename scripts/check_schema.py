"""Check durable local storage and the language-neutral schema with real SQLite."""
from pathlib import Path
import json
import sqlite3
import tempfile
import unittest

SCHEMA = Path(__file__).resolve().parents[1] / "src-tauri/migrations/001_initial.sql"
STAMP = "2026-11-06T12:00:00Z"


class StorageChecks(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="mezhdu-delom-check-")
        self.path = Path(self.directory.name) / "test.db"
        self.db = sqlite3.connect(self.path)
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript(SCHEMA.read_text())
        self.db.executescript(SCHEMA.with_name("002_library.sql").read_text())
        self.db.executescript(SCHEMA.with_name("003_parts_of_speech.sql").read_text())
        self.db.executescript(SCHEMA.with_name("004_practice.sql").read_text())
        self.db.executescript(SCHEMA.with_name("005_drilling.sql").read_text())
        self.db.executescript(SCHEMA.with_name("006_tags.sql").read_text())

    def tearDown(self):
        self.db.close()
        self.directory.cleanup()

    def add_card(self, card_id="card-1", language="zh", text="学习"):
        self.db.execute(
            "INSERT INTO cards (id, source_language, target_language, source_text, created_at, updated_at) VALUES (?, ?, 'ru', ?, ?, ?)",
            (card_id, language, text, STAMP, STAMP),
        )

    def test_data_and_settings_survive_reopen(self):
        self.add_card()
        self.db.execute("UPDATE settings SET value = 'pinyin' WHERE key = 'chinesePrompt'")
        self.db.commit()
        with sqlite3.connect(self.path) as reopened:
            self.assertEqual(reopened.execute("SELECT source_text FROM cards").fetchone()[0], "学习")
            self.assertEqual(reopened.execute("SELECT value FROM settings WHERE key = 'chinesePrompt'").fetchone()[0], "pinyin")

    def test_readings_and_japanese_forms_share_schema(self):
        self.add_card()
        self.add_card("card-2", "ja", "勉強")
        for form_id, card_id, text, notation in [
            ("form-1", "card-1", "xuéxí", "pinyin"),
            ("form-2", "card-2", "べんきょう", "kana"),
        ]:
            self.db.execute(
                "INSERT INTO word_forms (id, card_id, role, text, notation, metadata_json, created_at, updated_at) VALUES (?, ?, 'reading', ?, ?, ?, ?, ?)",
                (form_id, card_id, text, notation, json.dumps({"example": True}), STAMP, STAMP),
            )
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM word_forms").fetchone()[0], 2)

    def test_only_final_results_and_unique_cards_per_session(self):
        self.add_card()
        self.db.execute(
            "INSERT INTO practice_sessions (id, options_json, planned_count, created_at, updated_at) VALUES ('session-1', '{}', 20, ?, ?)",
            (STAMP, STAMP),
        )
        statement = "INSERT INTO answers (id, session_id, card_id, direction, outcome, created_at, updated_at) VALUES (?, 'session-1', 'card-1', 'to-foreign', ?, ?, ?)"
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(statement, ("answer-invalid", "wrong-attempt", STAMP, STAMP))
        self.db.execute(statement, ("answer-1", "skipped", STAMP, STAMP))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(statement, ("answer-2", "correct", STAMP, STAMP))

    def test_deletion_tombstone_excludes_card_and_keeps_history(self):
        self.add_card()
        self.db.execute(
            "INSERT INTO practice_sessions (id, options_json, planned_count, created_at, updated_at) VALUES ('session-1', '{}', 1, ?, ?)",
            (STAMP, STAMP),
        )
        self.db.execute(
            "INSERT INTO answers (id, session_id, card_id, direction, outcome, created_at, updated_at) VALUES ('answer-1', 'session-1', 'card-1', 'to-native', 'correct', ?, ?)",
            (STAMP, STAMP),
        )
        self.db.execute("UPDATE cards SET deleted_at = ?, revision = revision + 1", (STAMP,))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM cards WHERE deleted_at IS NULL").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT revision FROM cards").fetchone()[0], 2)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM answers").fetchone()[0], 1)

    def test_foreign_keys_prevent_orphan_forms(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO word_forms (id, card_id, role, text, created_at, updated_at) VALUES ('orphan', 'missing', 'reading', 'test', ?, ?)",
                (STAMP, STAMP),
            )

    def test_additional_languages_and_images_survive_reopen(self):
        self.db.execute(
            "INSERT INTO study_languages (code, name, name_key, direction, created_at, updated_at) VALUES ('ar', 'Арабский', 'арабский', 'rtl', ?, ?)",
            (STAMP, STAMP),
        )
        self.add_card("arabic-card", "ar", "كتاب")
        self.db.execute(
            "INSERT INTO card_assets (id, card_id, kind, mime_type, image_data, created_at, updated_at) VALUES ('image-1', 'arabic-card', 'image', 'image/jpeg', 'data:image/jpeg;base64,example', ?, ?)",
            (STAMP, STAMP),
        )
        self.db.commit()
        with sqlite3.connect(self.path) as reopened:
            self.assertEqual(reopened.execute("SELECT direction FROM study_languages WHERE code = 'ar'").fetchone()[0], 'rtl')
            self.assertEqual(reopened.execute("SELECT source_text FROM cards WHERE source_language = 'ar'").fetchone()[0], 'كتاب')
            self.assertTrue(reopened.execute("SELECT image_data FROM card_assets").fetchone()[0].startswith('data:image/jpeg;'))

    def test_library_migration_keeps_preexisting_cards(self):
        legacy = sqlite3.connect(':memory:')
        try:
            legacy.executescript(SCHEMA.read_text())
            legacy.execute("INSERT INTO cards (id, source_language, target_language, source_text, created_at, updated_at) VALUES ('old', 'ja', 'ru', '猫', ?, ?)", (STAMP, STAMP))
            legacy.executescript(SCHEMA.with_name('002_library.sql').read_text())
            self.assertEqual(legacy.execute("SELECT source_text FROM cards WHERE id = 'old'").fetchone()[0], '猫')
            self.assertEqual(legacy.execute("SELECT code FROM study_languages WHERE code = 'ja'").fetchone()[0], 'ja')
        finally:
            legacy.close()

    def test_parts_of_speech_are_optional_and_persist_with_multiple_values(self):
        self.add_card('drink', 'en', 'drink')
        self.add_card('unmarked', 'en', 'huge')
        for identifier, part in [('pos-1', 'noun'), ('pos-2', 'verb')]:
            self.db.execute(
                "INSERT INTO card_parts_of_speech (id, card_id, part_of_speech, created_at, updated_at) VALUES (?, 'drink', ?, ?, ?)",
                (identifier, part, STAMP, STAMP),
            )
        self.db.commit()
        with sqlite3.connect(self.path) as reopened:
            self.assertEqual(reopened.execute("SELECT part_of_speech FROM card_parts_of_speech WHERE card_id = 'drink' ORDER BY part_of_speech").fetchall(), [('noun',), ('verb',)])
            self.assertEqual(reopened.execute("SELECT COUNT(*) FROM card_parts_of_speech WHERE card_id = 'unmarked'").fetchone()[0], 0)
            self.assertEqual(reopened.execute("SELECT card_id FROM card_parts_of_speech WHERE part_of_speech = 'verb' AND deleted_at IS NULL").fetchall(), [('drink',)])
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO card_parts_of_speech (id, card_id, part_of_speech, created_at, updated_at) VALUES ('duplicate', 'drink', 'verb', ?, ?)", (STAMP, STAMP)
            )

    def test_parts_of_speech_upgrade_keeps_existing_library_unmarked(self):
        legacy = sqlite3.connect(':memory:')
        try:
            legacy.executescript(SCHEMA.read_text())
            legacy.executescript(SCHEMA.with_name('002_library.sql').read_text())
            legacy.execute("INSERT INTO cards (id, source_language, target_language, source_text, created_at, updated_at) VALUES ('old', 'zh', 'ru', '想', ?, ?)", (STAMP, STAMP))
            legacy.executescript(SCHEMA.with_name('003_parts_of_speech.sql').read_text())
            self.assertEqual(legacy.execute("SELECT source_text FROM cards WHERE id = 'old'").fetchone()[0], '想')
            self.assertEqual(legacy.execute("SELECT COUNT(*) FROM card_parts_of_speech").fetchone()[0], 0)
        finally:
            legacy.close()

    def test_drilling_upgrade_preserves_words_and_preferences(self):
        legacy = sqlite3.connect(':memory:')
        try:
            for name in ['001_initial.sql', '002_library.sql', '003_parts_of_speech.sql', '004_practice.sql']:
                legacy.executescript(SCHEMA.with_name(name).read_text())
            legacy.execute("INSERT INTO cards (id, source_language, target_language, source_text, created_at, updated_at) VALUES ('old','en','ru','hello',?,?)", (STAMP, STAMP))
            legacy.execute("UPDATE settings SET value = 'characters' WHERE key = 'chinesePrompt'")
            legacy.executescript(SCHEMA.with_name('005_drilling.sql').read_text())
            self.assertEqual(legacy.execute("SELECT source_text FROM cards WHERE id = 'old'").fetchone()[0], 'hello')
            self.assertEqual(legacy.execute("SELECT value FROM settings WHERE key = 'chinesePrompt'").fetchone()[0], 'characters')
            self.assertEqual(legacy.execute("SELECT COUNT(*) FROM drill_phrases").fetchone()[0], 0)
        finally:
            legacy.close()

    def test_phrases_are_durable_and_separate_from_cards_and_answers(self):
        self.add_card('word', 'en', 'work')
        insert = "INSERT INTO drill_phrases (id, source_language, text, topic, grammar_section, created_at, updated_at) VALUES (?,?,?,?,?,?,?)"
        self.db.execute(insert, ('phrase', 'en', 'She works here.', 'Work', 'Present Simple', STAMP, STAMP))
        self.db.commit()
        with sqlite3.connect(self.path) as reopened:
            self.assertEqual(reopened.execute("SELECT text, topic, grammar_section FROM drill_phrases WHERE source_language = 'en'").fetchone(), ('She works here.', 'Work', 'Present Simple'))
            self.assertEqual(reopened.execute("SELECT COUNT(*) FROM cards").fetchone()[0], 1)
            self.assertEqual(reopened.execute("SELECT COUNT(*) FROM answers").fetchone()[0], 0)
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                self.db.execute(insert, ('batch-valid', 'en', 'First.', '', '', STAMP, STAMP))
                self.db.execute(insert, ('batch-invalid', 'missing-language', 'Second.', '', '', STAMP, STAMP))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM drill_phrases WHERE id = 'batch-valid'").fetchone()[0], 0)


    def test_tags_survive_reopen_for_both_words_and_phrases(self):
        self.add_card()
        tags = ['урок_3', 'phrasal-verbs', 'размеры и форма']
        value = json.dumps(tags, ensure_ascii=False)
        self.db.execute("UPDATE cards SET tags_json=? WHERE id='card-1'", (value,))
        self.db.execute("INSERT INTO drill_phrases(id, source_language, text, tags_json, created_at, updated_at) VALUES ('phrase','en','A phrase.',?,?,?)", (value, STAMP, STAMP))
        self.db.commit()
        with sqlite3.connect(self.path) as reopened:
            self.assertEqual(json.loads(reopened.execute("SELECT tags_json FROM cards WHERE id='card-1'").fetchone()[0]), tags)
            self.assertEqual(json.loads(reopened.execute("SELECT tags_json FROM drill_phrases WHERE id='phrase'").fetchone()[0]), tags)

    def test_tags_upgrade_keeps_old_words_phrases_and_answers_unchanged(self):
        legacy = sqlite3.connect(':memory:')
        try:
            for path in sorted(SCHEMA.parent.glob('*.sql')):
                if path.name.startswith('006_'):
                    break
                legacy.executescript(path.read_text())
            legacy.execute("INSERT INTO cards(id, source_language, target_language, source_text, created_at, updated_at) VALUES ('old','zh','ru','hello','old-time','old-time')")
            legacy.execute("INSERT INTO drill_phrases(id, source_language, text, created_at, updated_at) VALUES ('phrase','en','Old phrase.','old-time','old-time')")
            legacy.executescript(SCHEMA.with_name('006_tags.sql').read_text())
            self.assertEqual(legacy.execute("SELECT source_text, created_at, updated_at, revision, tags_json FROM cards WHERE id='old'").fetchone(), ('hello', 'old-time', 'old-time', 1, '[]'))
            self.assertEqual(legacy.execute("SELECT text, revision, tags_json FROM drill_phrases WHERE id='phrase'").fetchone(), ('Old phrase.', 1, '[]'))
            self.assertEqual(legacy.execute("SELECT count(*) FROM answers").fetchone()[0], 0)
            with self.assertRaises(sqlite3.IntegrityError):
                legacy.execute("UPDATE cards SET tags_json='{}'")
        finally:
            legacy.close()

    def test_first_launch_has_no_languages_and_keeps_the_chosen_one_after_reopen(self):
        self.db.executescript(SCHEMA.with_name('007_first_language.sql').read_text())
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM study_languages').fetchone()[0], 0)
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM cards').fetchone()[0], 0)
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM drill_phrases').fetchone()[0], 0)
        self.db.execute("INSERT INTO study_languages(code,name,name_key,direction,created_at,updated_at) VALUES ('ar','Арабский','арабский','rtl',?,?)", (STAMP, STAMP))
        self.db.execute("INSERT INTO settings(key,value,updated_at) VALUES ('activeLanguage','ar',?)", (STAMP,))
        self.db.commit()
        with sqlite3.connect(self.path) as reopened:
            self.assertEqual(reopened.execute('SELECT code,direction FROM study_languages').fetchall(), [('ar', 'rtl')])
            self.assertEqual(reopened.execute("SELECT value FROM settings WHERE key='activeLanguage'").fetchone()[0], 'ar')

    def test_first_language_upgrade_preserves_every_used_or_customized_installation(self):
        cases = [
            "INSERT INTO cards(id,source_language,target_language,source_text,created_at,updated_at) VALUES ('old','zh','ru','字','1','1')",
            "INSERT INTO cards(id,source_language,target_language,source_text,created_at,updated_at,deleted_at) VALUES ('deleted','en','ru','old','1','1','2')",
            "INSERT INTO drill_phrases(id,source_language,text,created_at,updated_at) VALUES ('p','zh','你好','1','1')",
            "INSERT INTO practice_sessions(id,options_json,planned_count,created_at,updated_at) VALUES ('s','{}',1,'1','1')",
            "INSERT INTO drill_sessions(id,source_language,options_json,queue_json,created_at,updated_at) VALUES ('s','zh','{}','[]','1','1')",
            "INSERT INTO settings(key,value,updated_at) VALUES ('activeLanguage','en','1')",
            "INSERT INTO study_languages(code,name,name_key,direction,created_at,updated_at) VALUES ('he','Иврит','иврит','rtl','1','1')",
            "UPDATE study_languages SET deleted_at='2',revision=2 WHERE code='zh'",
            "UPDATE study_languages SET revision=2 WHERE code='en'",
            "UPDATE study_languages SET name='English',name_key='english' WHERE code='en'",
            "UPDATE settings SET value='characters' WHERE key='chinesePrompt'",
        ]
        for change in cases:
            with self.subTest(change=change), sqlite3.connect(':memory:') as legacy:
                for path in sorted(SCHEMA.parent.glob('*.sql')):
                    if path.name.startswith('007_'):
                        break
                    legacy.executescript(path.read_text())
                legacy.execute(change)
                before = '\n'.join(legacy.iterdump())
                legacy.executescript(SCHEMA.with_name('007_first_language.sql').read_text())
                self.assertEqual('\n'.join(legacy.iterdump()), before)

if __name__ == "__main__":
    unittest.main(verbosity=2)
