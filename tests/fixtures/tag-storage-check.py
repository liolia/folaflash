"""Execute real repository statements/selects on a disposable migrated SQLite database."""
import json
from pathlib import Path
import sqlite3
import sys

data = json.load(sys.stdin)
db = sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
for path in sorted((Path(__file__).resolve().parents[2] / 'src-tauri/migrations').glob('*.sql')):
    db.executescript(path.read_text())
# A new installation now has no languages until the user adds one.
for code, name in [('en', 'Английский'), ('zh', 'Китайский')]:
    db.execute("INSERT INTO study_languages(code,name,name_key,direction,created_at,updated_at) VALUES (?,?,?,'ltr','old-time','old-time')", (code, name, name.lower()))
for identifier, language, tags in [('a', 'zh', ['old']), ('b', 'zh', ['keep']), ('c', 'en', ['outside'])]:
    db.execute("INSERT INTO cards(id, source_language, target_language, source_text, created_at, updated_at, tags_json) VALUES (?,?,'ru',?,'old-time','old-time',?)", (identifier, language, identifier, json.dumps(tags)))
    db.execute("INSERT INTO translations(id, card_id, text, created_at, updated_at) VALUES (?,?,?,'1','1')", ('t'+identifier, identifier, 'translation'))
    db.execute("INSERT INTO word_forms(id, card_id, role, text, created_at, updated_at) VALUES (?,?,'reading',?,'1','1')", ('f'+identifier, identifier, 'reading'))
for identifier, language, tags in [('p', 'en', ['old']), ('q', 'en', ['keep']), ('r', 'zh', ['outside'])]:
    db.execute("INSERT INTO drill_phrases(id, source_language, text, topic, grammar_section, created_at, updated_at, tags_json) VALUES (?,?,?,'Topic','Grammar','old-time','old-time',?)", (identifier, language, identifier, json.dumps(tags)))
db.execute("INSERT INTO practice_sessions(id, options_json, planned_count, created_at, updated_at) VALUES ('session','{}',1,'1','1')")
db.execute("INSERT INTO answers(id, session_id, card_id, direction, outcome, created_at, updated_at) VALUES ('answer','session','a','to-native','correct','1','1')")
if data.get('stale'):
    table, identifier = ('cards', 'b') if data['kind'] == 'cards' else ('drill_phrases', 'q')
    db.execute(f'UPDATE {table} SET revision=2 WHERE id=?', (identifier,))
if data.get('wrongLanguage'):
    table, identifier = ('cards', 'b') if data['kind'] == 'cards' else ('drill_phrases', 'q')
    db.execute(f"UPDATE {table} SET source_language=? WHERE id=?", ('en' if data['kind'] == 'cards' else 'zh', identifier))
db.commit()
error = None
try:
    with db:
        for item in data.get('statements', []):
            count = db.execute(item['sql'], item['values']).rowcount
            if 'expectedRows' in item and count != item['expectedRows']:
                raise RuntimeError('This card has changed. Reopen it before saving.')
except Exception as reason:
    error = str(reason)
rows = []
if data.get('query'):
    cursor = db.execute(data['query'], data.get('values', []))
    rows = [dict(zip([column[0] for column in cursor.description], row)) for row in cursor]
result = {'error': error, 'rows': rows,
          'cards': [dict(zip(['id','source','created','revision','tags'], [*row[:4],json.loads(row[4])])) for row in db.execute('SELECT id,source_text,created_at,revision,tags_json FROM cards ORDER BY id')],
          'phrases': [dict(zip(['id','text','topic','grammar','created','revision','tags'], [*row[:6],json.loads(row[6])])) for row in db.execute('SELECT id,text,topic,grammar_section,created_at,revision,tags_json FROM drill_phrases ORDER BY id')],
          'answers': db.execute('SELECT count(*) FROM answers').fetchone()[0],
          'translations': db.execute('SELECT count(*) FROM translations WHERE deleted_at IS NULL').fetchone()[0],
          'readings': db.execute('SELECT count(*) FROM word_forms WHERE deleted_at IS NULL').fetchone()[0]}
print(json.dumps(result)); db.close()
