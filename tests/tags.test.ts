import test from 'node:test';
import assert from 'node:assert/strict';
import { availableTags, changeTags, hasTags, normalizeTags, readTags, tagKey } from '../src/domain/tags.ts';
import { filterPhrases } from '../src/features/drilling/domain.ts';

test('free-form tags preserve punctuation, scripts and accents while deduplicating case and spaces', () => {
  assert.deepEqual(normalizeTags([' Размеры ', 'размеры', 'phrasal-verbs', 'урок_3', 'размеры  и\tформа', 'еда, напитки', '颜色', '🟢', '', ' e\u0301 ']), ['Размеры', 'phrasal-verbs', 'урок_3', 'размеры и форма', 'еда, напитки', '颜色', '🟢', 'é']);
  assert.notEqual(tagKey('урок-3'), tagKey('урок_3'));
  assert.notEqual(tagKey('xué'), tagKey('xue'));
});
test('filtering requires all selected tags and remains compatible with untagged old snapshots', () => {
  assert.equal(hasTags({}, []), true); assert.equal(hasTags({}, ['размеры']), false);
  assert.equal(hasTags({ tags: ['Прилагательные', 'Размеры'] }, ['прилагательные', 'РАЗМЕРЫ']), true);
  assert.equal(hasTags({ tags: ['прилагательные'] }, ['прилагательные', 'размеры']), false);
  assert.deepEqual(availableTags([{ tags: ['Размеры'] }, {}, { tags: ['размеры', 'Цвета'] }]), ['Размеры', 'Цвета']);
});
test('bulk add preserves existing tags, bulk remove uses exact normalized names and never mutates source arrays', () => {
  const existing = ['урок_3', 'Прилагательные'];
  assert.deepEqual(changeTags(existing, ['прилагательные', 'размеры'], 'add'), ['урок_3', 'Прилагательные', 'размеры']);
  assert.deepEqual(changeTags(existing, [' ПРИЛАГАТЕЛЬНЫЕ '], 'remove'), ['урок_3']);
  assert.deepEqual(changeTags(existing, ['урок'], 'remove'), existing);
  assert.deepEqual(existing, ['урок_3', 'Прилагательные']);
  assert.deepEqual(readTags('["a","A",null,4]'), ['a']);
});
test('phrase tags intersect with existing topic and grammar filters', () => {
  const base = { deletedAt: null, topic: 'Work', grammar: 'Present Simple', tags: ['урок_3'] };
  const items = [base, { ...base, topic: 'Travel' }, { ...base, tags: [] }];
  assert.deepEqual(filterPhrases(items as Parameters<typeof filterPhrases>[0], 'Work', 'Present Simple', ['урок_3']), [base]);
});
