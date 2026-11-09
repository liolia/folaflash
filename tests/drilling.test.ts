import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyPhrase, filterPhrases, parsePhrases, phraseLabels, selectDrillPhrases } from '../src/features/drilling/domain.ts';
import type { Phrase } from '../src/features/drilling/models.ts';

function phrase(id: string, topic = '', grammar = ''): Phrase {
  return { ...emptyPhrase('en'), id, text: id, topic, grammar, createdAt: '2026-11-09', updatedAt: '2026-11-09', deletedAt: null, revision: 1 };
}
test('phrase import preserves each complete line, punctuation and writing system', () => {
  assert.deepEqual(parsePhrases('\uFEFF I work here, every day.\r\n\r\n你好吗？\nOne phrase — one line (really).\r'),
    ['I work here, every day.', '你好吗？', 'One phrase — one line (really).']);
});
test('topic and grammar intersect independently and ignore case and outer spaces', () => {
  const phrases = [phrase('a', ' Work ', 'Future Continuous'), phrase('b', 'Work', 'Present Simple'), phrase('c', 'Travel', 'Future Continuous')];
  assert.equal(phraseLabels(phrases, 'topic').length, 2);
  assert.deepEqual(filterPhrases(phrases, 'work', 'future continuous').map((p) => p.id), ['a']);
  assert.deepEqual(filterPhrases(phrases, '', 'future continuous').map((p) => p.id), ['a', 'c']);
  assert.deepEqual(filterPhrases(phrases, 'missing', ''), []);
});
test('a workout caps the set, excludes tombstones and never repeats ids or mutates the library', () => {
  const original = Array.from({ length: 12 }, (_, i) => phrase(String(i)));
  const input = [...original, original[0], { ...phrase('deleted'), deletedAt: '2026-11-09' }];
  const selected = selectDrillPhrases(input, 10, () => 0);
  assert.equal(selected.length, 10);
  assert.equal(new Set(selected.map((p) => p.id)).size, 10);
  assert.equal(selected.some((p) => p.id === 'deleted'), false);
  assert.deepEqual(input.slice(0, 12), original);
  assert.equal(selectDrillPhrases(original.slice(0, 3), 5).length, 3);
});
