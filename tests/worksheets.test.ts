import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultWorksheetOptions, makeWorksheetDocument, maxWorksheetRows, normalizeWorksheetOptions, worksheetCells, worksheetCharacters, WORD_GAP, WORKSHEET_HEIGHT } from '../src/features/printing/worksheet-model.ts';
import type { CellSize } from '../src/features/printing/worksheet-model.ts';
const cards = Array.from({ length: 20 }, (_, i) => ({ id: String(i), source: '米饭', reading: 'mǐfàn', translation: `рис ${i}` }));

test('a writing cell preserves a complete grapheme, supplementary Han and variation selectors', () => {
  assert.deepEqual(worksheetCharacters('米 饭\n𠮷 辻\u{E0100}'), ['米', '饭', '𠮷', '辻\u{E0100}']);
  assert.deepEqual(worksheetCharacters('你好！'), ['你', '好', '！']);
  assert.equal(cards[0].source, '米饭');
});
test('all three writing modes repeat whole words and leave incomplete spare groups blank', () => {
  const blank = worksheetCells(['米', '饭'], 13, 'blank');
  assert.deepEqual(blank.slice(0, 3), [{ text: '米', ink: 'black' }, { text: '饭', ink: 'black' }, { text: '', ink: 'empty' }]);
  const guided = worksheetCells(['米', '饭'], 13, 'guided');
  assert.equal(guided.filter((cell) => cell.ink === 'black').length, 2);
  assert.equal(guided.filter((cell) => cell.ink === 'gray').map((cell) => cell.text).join(''), '米饭米饭');
  const trace = worksheetCells(['米', '饭'], 13, 'trace');
  assert.equal(trace.filter((cell) => cell.ink === 'gray').length, 12);
  assert.deepEqual(trace[12], { text: '', ink: 'empty' });
  assert.equal(worksheetCells(['一', '二', '三', '四', '五', '六'], 10, 'guided').filter((cell) => cell.ink === 'gray').length, 0);
});
test('all sizes paginate complete word blocks with no lost cards or split rows', () => {
  for (const cellSize of [15, 20, 25] as CellSize[]) {
    const options = { ...defaultWorksheetOptions(), cellSize };
    const document = makeWorksheetDocument(cards, options);
    assert.deepEqual(document.pages.flatMap((page) => page.blocks.map((block) => block.card.id)), cards.map((card) => card.id));
    assert.equal(document.issues.length, 0);
    assert.equal(document.columns, Math.floor(200 / cellSize));
    for (const page of document.pages) assert.ok(page.blocks.reduce((sum, block) => sum + block.height, 0) + WORD_GAP * (page.blocks.length - 1) <= WORKSHEET_HEIGHT);
  }
  const document = makeWorksheetDocument(cards, { ...defaultWorksheetOptions(), rowsByCard: { '0': 13 } });
  assert.equal(document.pages[0].blocks.length, 1);
  assert.equal(document.pages[0].blocks[0].rows, 13);
  assert.equal(document.pages[1].blocks[0].card.id, '1');
});
test('global and individual row counts stay within one page when size or captions change', () => {
  const options = { ...defaultWorksheetOptions(), rows: 18, rowsByCard: { a: 17, b: -1 }, cellSize: 25 as const };
  const normalized = normalizeWorksheetOptions(options);
  assert.equal(maxWorksheetRows(normalized), 10);
  assert.equal(normalized.rows, 10); assert.equal(normalized.rowsByCard.a, 10); assert.equal(normalized.rowsByCard.b, 1);
  assert.equal(options.rows, 18); assert.equal(options.rowsByCard.a, 17);
  assert.equal(maxWorksheetRows({ cellSize: 15, showTranslation: false }), 18);
});
test('oversized or empty words are explicit issues instead of silently truncated printed material', () => {
  const tooLong = { ...cards[0], id: 'long', source: '一二三四五六七八九十百' };
  const source = [cards[0], tooLong, { ...cards[0], id: 'empty', source: '  ' }];
  const document = makeWorksheetDocument(source, defaultWorksheetOptions());
  assert.deepEqual(document.issues.map((issue) => issue.id), ['long', 'empty']);
  assert.equal(document.pages[0].blocks[0].card.id, cards[0].id);
  assert.equal(makeWorksheetDocument([tooLong], { ...defaultWorksheetOptions(), cellSize: 15 }).issues.length, 0);
  assert.equal(tooLong.source, '一二三四五六七八九十百');
});
