"""Run the repository's actual SQL against a disposable SQLite database, never app data."""
import json
from pathlib import Path
import sqlite3
import sys

db = sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys = ON')
for path in sorted((Path(__file__).resolve().parents[2] / 'src-tauri/migrations').glob('*.sql')):
    db.executescript(path.read_text())
for identifier, language in [('a', 'zh'), ('b', 'zh'), ('c', 'zh'), ('d', 'en')]:
    db.execute("INSERT INTO cards(id, source_language, target_language, source_text, created_at, updated_at) VALUES (?,?,'ru',?,'1','1')", (identifier, language, identifier))
    db.execute("INSERT INTO translations(id, card_id, text, created_at, updated_at) VALUES (?,?,?,'1','1')", ('t' + identifier, identifier, 'translation'))
    db.execute("INSERT INTO word_forms(id, card_id, role, text, created_at, updated_at) VALUES (?,?,'reading',?,'1','1')", ('f' + identifier, identifier, 'reading'))
    db.execute("INSERT INTO card_assets(id, card_id, kind, mime_type, image_data, created_at, updated_at) VALUES (?,?,'image','image/png','saved-image','1','1')", ('i' + identifier, identifier))
    db.execute("INSERT INTO card_parts_of_speech(id, card_id, part_of_speech, created_at, updated_at) VALUES (?,?,'noun','1','1')", ('p' + identifier, identifier))
db.execute("INSERT INTO practice_sessions(id, options_json, planned_count, created_at, updated_at) VALUES ('session','{}',2,'1','1')")
for identifier in ['a', 'b']:
    db.execute("INSERT INTO answers(id, session_id, card_id, direction, outcome, created_at, updated_at) VALUES (?,'session',?,'to-native','correct','1','1')", ('answer-' + identifier, identifier))
if sys.argv[1] == 'stale':
    db.execute("UPDATE cards SET revision = 2 WHERE id = 'b'")
if sys.argv[1] == 'wrong-language':
    db.execute("UPDATE cards SET source_language = 'en' WHERE id = 'b'")
db.commit()
error = None
try:
    with db:
        for statement in json.load(sys.stdin):
            affected = db.execute(statement['sql'], statement['values']).rowcount
            if 'expectedRows' in statement and affected != statement['expectedRows']:
                raise RuntimeError('This card has changed. Reopen it before saving.')
except Exception as reason:
    error = str(reason)
result = {
    'error': error,
    'live': [row[0] for row in db.execute('SELECT id FROM cards WHERE deleted_at IS NULL ORDER BY id')],
    'children': {table: [row[0] for row in db.execute(f'SELECT card_id FROM {table} WHERE deleted_at IS NULL ORDER BY card_id')] for table in ['translations', 'word_forms', 'card_assets', 'card_parts_of_speech']},
    'images': dict(db.execute('SELECT card_id, image_data FROM card_assets')),
    'revisions': dict(db.execute('SELECT id, revision FROM cards')),
    'answers': db.execute('SELECT count(*) FROM answers').fetchone()[0],
}
print(json.dumps(result))
db.close()
