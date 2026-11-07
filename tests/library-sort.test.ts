import test from 'node:test';
import assert from 'node:assert/strict';
import type { Card } from '../src/domain/models.ts';
import { sortLibraryCards } from '../src/domain/library-sort.ts';

function word(id: string, sourceText: string, translation: string, createdAt: string, reading = ''): Card {
  return { id, sourceLanguage: 'en', targetLanguage: 'ru', sourceText, translations: [translation],
    transcription: null, note: null, example: null, status: 'learning', partsOfSpeech: [], assets: [],
    forms: reading ? [{ id: `reading-${id}`, cardId: id, role: 'reading', text: reading, notation: 'pinyin', script: 'Latn', metadata: {}, createdAt, updatedAt: createdAt, deletedAt: null, revision: 1 }] : [],
    createdAt, updatedAt: createdAt, deletedAt: null, revision: 1 };
}

test('newest sorting uses creation time and keeps original cards and order intact', () => {
  const cards = [word('old', 'apple', 'яблоко', '2026-01-01'), word('new', 'book', 'книга', '2026-02-01')];
  cards[0].updatedAt = '2026-03-01';
  const before = JSON.stringify(cards);
  assert.deepEqual(sortLibraryCards(cards, 'newest', 'en').map((card) => card.id), ['new', 'old']);
  assert.equal(JSON.stringify(cards), before);
});

test('source and Russian translation alphabets produce independent orders', () => {
  const cards = [word('a', 'Apple', 'яблоко', '2026-01-01'), word('b', 'book', 'книга', '2026-01-02'), word('c', 'zebra', 'зебра', '2026-01-03')];
  assert.deepEqual(sortLibraryCards(cards, 'source', 'en').map((card) => card.id), ['a', 'b', 'c']);
  assert.deepEqual(sortLibraryCards(cards, 'translation', 'en').map((card) => card.id), ['c', 'b', 'a']);
  assert.doesNotThrow(() => sortLibraryCards(cards, 'source', 'custom-test-language'));
});

test('Chinese sorting uses toned or numbered pinyin and places missing readings last', () => {
  const cards = [word('x', '学期', 'семестр', '2026-01-01', 'xue2qi1'), word('none', '明年', 'следующий год', '2026-02-01'),
    word('s', '商店', 'магазин', '2026-01-02', 'shāngdiàn'), word('c', '茶', 'чай', '2026-01-03', 'chá')];
  assert.deepEqual(sortLibraryCards(cards, 'source', 'zh').map((card) => card.id), ['c', 's', 'x', 'none']);
});

test('equal spellings use creation time as a deterministic tie-breaker', () => {
  const cards = [word('old', 'apple', 'яблоко', '2026-01-01'), word('new', 'Apple', 'яблоко', '2026-01-02')];
  assert.deepEqual(sortLibraryCards(cards, 'source', 'en').map((card) => card.id), ['new', 'old']);
});
