import test from 'node:test';
import assert from 'node:assert/strict';
import { searchKey } from '../src/domain/search.ts';
import { wordKey } from '../src/domain/import.ts';

test('search finds a pinyin prefix regardless of its written tone', () => {
  for (const reading of ['xuéqī', 'xuě', 'xuè', 'xuē', 'xue2qi1']) {
    assert.ok(searchKey(reading).includes(searchKey('xue')), reading);
    assert.ok(searchKey(reading).includes(searchKey('xu')), reading);
  }
  assert.equal(searchKey('XUE2'), searchKey('xué'));
  assert.equal(searchKey('счётное'), searchKey('счетное'));
});

test('search preserves ü and the duplicate key still distinguishes Chinese tones', () => {
  assert.notEqual(searchKey('lǜ'), searchKey('lù'));
  assert.notEqual(wordKey('mā'), wordKey('má'));
  assert.ok(searchKey('звезда 星星 xīngxing').includes(searchKey('星星')));
});
