import test from 'node:test';
import assert from 'node:assert/strict';
import { emptySlots, makePrintCards, printPages, sheetCount, sheetSlots } from '../src/features/printing/model.ts';
import type { CardPrintJob, PrintableCard } from '../src/features/printing/model.ts';

const cards: PrintableCard[] = Array.from({ length: 21 }, (_, i) => ({ id: String(i), source: `字${i}`, reading: 'zì', translation: `перевод ${i}` }));
const job: CardPrintJob = { language: { code: 'zh', name: 'Китайский', direction: 'ltr' }, cards, showReading: true, sides: 'both' };
test('A4 sets have twenty slots, and the final sheet retains empty cells', () => {
  assert.equal(sheetCount(0), 0); assert.equal(sheetCount(20), 1); assert.equal(sheetCount(21), 2);
  assert.equal(emptySlots(20), 0); assert.equal(emptySlots(21), 19);
  assert.equal(sheetSlots(cards, 1, 'front').length, 20);
  assert.equal(sheetSlots(cards, 1, 'front')[0]?.id, '20');
  assert.equal(sheetSlots(cards, 1, 'front').filter((card) => card === null).length, 19);
});
test('long-edge duplex mirrors columns without reversing rows or sheets', () => {
  const back = sheetSlots(cards, 0, 'back');
  assert.deepEqual(back.slice(0, 4).map((card) => card?.id), ['3', '2', '1', '0']);
  assert.deepEqual(back.slice(16).map((card) => card?.id), ['19', '18', '17', '16']);
  assert.equal(sheetSlots(cards, 1, 'back')[3]?.id, '20');
  assert.equal(sheetSlots(cards, 1, 'back')[0], null);
});
test('PDF pages alternate each front and its matching back, with optional single-side jobs', () => {
  assert.deepEqual(printPages(job), [{ sheet: 0, side: 'front' }, { sheet: 0, side: 'back' }, { sheet: 1, side: 'front' }, { sheet: 1, side: 'back' }]);
  assert.deepEqual(printPages({ ...job, sides: 'back' }), [{ sheet: 0, side: 'back' }, { sheet: 1, side: 'back' }]);
});
test('print cards preserve full spelling, punctuation and translations without modifying the library', () => {
  const base = { id: 'a', sourceText: 'слово <не HTML>', translations: ['одно, другое (пояснение)', 'третий вариант'], forms: [{ role: 'reading', text: 'ni3 hao3' }], deletedAt: null };
  const result = makePrintCards([base, base, { ...base, id: 'removed', deletedAt: '2026-12-03' }] as Parameters<typeof makePrintCards>[0]);
  assert.deepEqual(result, [{ id: 'a', source: base.sourceText, translation: 'одно, другое (пояснение) / третий вариант', reading: 'ni3 hao3' }]);
  assert.equal(base.translations.length, 2);
});
