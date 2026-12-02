import test from 'node:test';
import assert from 'node:assert/strict';
import { canEnlargeWord } from '../src/domain/word-zoom.ts';

test('zoom follows writing systems, including custom languages and mixed phrases', () => {
  for (const text of ['鬱', '学校', '안녕하세요', 'العربية', 'ქართული', 'ภาษาไทย', 'I love 茶']) {
    assert.equal(canEnlargeWord(text), true, text);
  }
  for (const text of ['huge', 'déjà vu', 'xiǎng', 'счётное слово', '123 — !', '']) {
    assert.equal(canEnlargeWord(text), false, text);
  }
});
