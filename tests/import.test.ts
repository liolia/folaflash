import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { duplicateRows, looksLikeChinese, parseWordList, wordKey } from '../src/domain/import.ts';

test('phrases and hyphenated words survive CRLF and blank lines', () => {
  const rows = parseWordList('\uFEFFgive up — сдаваться\r\n\r\nwell-known - известный\r\na piece of cake – проще простого', false);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => row.sourceText), ['give up', 'well-known', 'a piece of cake']);
  assert.deepEqual(rows.map((row) => row.line), [1, 3, 4]);
});

test('Chinese two-column and three-column records retain exact tones', () => {
  const rows = parseWordList('学习 — xuéxí — учиться\n你好\tni3 hao3\tпривет\n大 — большой', true);
  assert.equal(rows[0].reading, 'xuéxí');
  assert.equal(rows[1].reading, 'ni3 hao3');
  assert.equal(rows[2].reading, '');
  assert.equal(rows[2].translation, 'большой');
});

test('malformed lines are kept for correction rather than silently imported', () => {
  const rows = parseWordList('without separator\nhuge — огромный — громадный\nword\t', false);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].parseError, true);
  assert.equal(rows[1].parseError, true);
  assert.equal(rows[2].translation, '');
});

test('Arabic is preserved without transliteration or punctuation guessing', () => {
  const rows = parseWordList('كتاب — книга\nمرحبا — привет', false);
  assert.equal(rows[0].sourceText, 'كتاب');
  assert.equal(rows[1].translation, 'привет');
});

test('duplicates include existing words and later included lines', () => {
  const rows = parseWordList(' HUGE — большой\ngive up — сдаваться\ngive   up — бросить', false);
  assert.deepEqual([...duplicateRows(rows, ['huge'])], [0, 2]);
  rows[1].included = false;
  assert.deepEqual([...duplicateRows(rows, ['huge'])], [0]);
});

test('word keys preserve meaningful diacritics', () => {
  assert.notEqual(wordKey('mā'), wordKey('má'));
  assert.equal(wordKey(' GIVE   UP '), wordKey('give up'));
});

test('the supplied alternating list produces exactly 15 complete Chinese cards', () => {
  const text = readFileSync(new URL('./fixtures/chinese-alternating.txt', import.meta.url), 'utf8');
  const rows = parseWordList(text, true);
  assert.equal(rows.length, 15);
  assert.ok(rows.every((row) => !row.parseError && row.sourceText && row.reading && row.translation));
  assert.deepEqual(rows[0], { line: 1, sourceText: '想', reading: 'xiǎng', translation: 'хотеть', included: true, parseError: false });
  assert.equal(rows[5].translation, 'после полудня, вторая половина дня');
  assert.equal(rows[9].translation, 'чашка, стакан');
  assert.equal(rows[13].translation, 'счетное слово для денежных единиц (юань, рубль и т.д.)');
  assert.equal(rows[14].sourceText, '那');
  assert.equal(rows[14].reading, 'nà');
  assert.equal(rows[14].translation, 'то (местоимение)');
});

test('copied Excel columns extract inline pinyin without requiring dashes', () => {
  const rows = parseWordList('想 (xiǎng)\tхотеть\r\n喝（hē）\tпить\r\n茶\tchá\tчай', true);
  assert.deepEqual(rows.map(({ sourceText, reading, translation, parseError }) => ({ sourceText, reading, translation, parseError })), [
    { sourceText: '想', reading: 'xiǎng', translation: 'хотеть', parseError: false },
    { sourceText: '喝', reading: 'hē', translation: 'пить', parseError: false },
    { sourceText: '茶', reading: 'chá', translation: 'чай', parseError: false },
  ]);
});

test('a missing translation does not shift the remaining alternating list', () => {
  const rows = parseWordList('想 (xiǎng)\n喝 (hē)\nпить\n茶 (chá)', true);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].sourceText, '想');
  assert.equal(rows[0].translation, '');
  assert.equal(rows[0].parseError, true);
  assert.equal(rows[1].sourceText, '喝');
  assert.equal(rows[1].translation, 'пить');
  assert.equal(rows[1].parseError, false);
  assert.equal(rows[2].parseError, true);
});

test('blank lines, bare characters and numeric tones work in paired Chinese lists', () => {
  const rows = parseWordList('想 (xiang3)\n\nхотеть\n\n茶\nчай', true);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].reading, 'xiang3');
  assert.equal(rows[1].reading, '');
  assert.equal(rows[1].translation, 'чай');
});

test('quoted Excel cells preserve escaped quotes and the content of line breaks', () => {
  const rows = parseWordList('"想 (xiǎng)"\t"хотеть\nжелать"\n"茶 (chá)"\t"чай ""улун"""', true);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].translation, 'хотеть желать');
  assert.equal(rows[1].translation, 'чай "улун"');
});

test('a quoted single-column Excel cell can contain a complete word/translation pair', () => {
  const rows = parseWordList('"想 (xiǎng)\nхотеть"\n"喝 (hē)\nпить"', true);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].sourceText, '想');
  assert.equal(rows[1].translation, 'пить');
});

test('tabular English phrases continue to work and Russian parentheses remain intact', () => {
  assert.equal(parseWordList('give up\tсдаваться\nwell-known\tизвестный', false)[0].sourceText, 'give up');
  const rows = parseWordList('这 (zhè)\nэто (местоимение)', true);
  assert.equal(rows[0].reading, 'zhè');
  assert.equal(rows[0].translation, 'это (местоимение)');
});

test('the supplied inline list splits every row into writing, pinyin and translation', () => {
  const inline = readFileSync(new URL('./fixtures/chinese-inline.txt', import.meta.url), 'utf8');
  const alternating = readFileSync(new URL('./fixtures/chinese-alternating.txt', import.meta.url), 'utf8');
  const rows = parseWordList(inline, true);
  assert.equal(rows.length, 15);
  assert.ok(rows.every((row) => !row.parseError && row.reading && row.translation));
  assert.deepEqual(rows.map((row) => row.sourceText), ['想', '喝', '茶', '吃', '米饭', '下午', '商店', '买', '个', '杯子', '这', '多少', '钱', '块', '那']);
  assert.deepEqual(rows.map(({ sourceText, reading, translation }) => ({ sourceText, reading, translation })),
    parseWordList(alternating, true).map(({ sourceText, reading, translation }) => ({ sourceText, reading, translation })));
  assert.equal(rows[0].reading, 'xiǎng');
  assert.equal(rows[13].translation, 'счетное слово для денежных единиц (юань, рубль и т.д.)');
  assert.equal(rows[14].translation, 'то (местоимение)');
});

test('inline reading accepts full-width parentheses and numeric tones', () => {
  const rows = parseWordList('想（xiang3） хотеть\n喝(hē)пить\n茶 (chá) — чай', true);
  assert.deepEqual(rows.map((row) => [row.sourceText, row.reading, row.translation]), [
    ['想', 'xiang3', 'хотеть'], ['喝', 'hē', 'пить'], ['茶', 'chá', 'чай'],
  ]);
});

test('inline translations retain dashes and parentheses without being treated as columns', () => {
  const row = parseWordList('下午 (xiàwǔ) после полудня — вторая половина дня (до вечера)', true)[0];
  assert.equal(row.sourceText, '下午');
  assert.equal(row.reading, 'xiàwǔ');
  assert.equal(row.translation, 'после полудня — вторая половина дня (до вечера)');
  assert.equal(row.parseError, false);
});

test('mixing inline and alternating cards does not consume the next source as a translation', () => {
  const rows = parseWordList('想 (xiǎng)\n喝 (hē) пить\n茶 (chá)\nчай\n米饭 (mǐfàn) рис', true);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].parseError, true);
  assert.equal(rows[0].translation, '');
  assert.deepEqual(rows.slice(1).map((row) => [row.sourceText, row.translation]), [['喝', 'пить'], ['茶', 'чай'], ['米饭', 'рис']]);
});

test('invalid or missing pinyin is left for correction rather than guessed', () => {
  const rows = parseWordList('想 () хотеть\n喝 (не пиньинь) пить\n茶 (chá)', true);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((row) => row.parseError));
});

test('the screenshot format separates bare pinyin and pairs physical lines into cards', () => {
  const text = '进 jìn\nвходить\n日 rì\nчисло, день\n学期 xuéqī\nсеместр\n星星 xīngxing\nзвезда';
  const rows = parseWordList(text);
  assert.deepEqual(rows.map(({ sourceText, reading, translation }) => [sourceText, reading, translation]), [
    ['进', 'jìn', 'входить'], ['日', 'rì', 'число, день'], ['学期', 'xuéqī', 'семестр'], ['星星', 'xīngxing', 'звезда'],
  ]);
  assert.ok(rows.every((row) => !row.parseError));
  assert.equal(looksLikeChinese(rows), true);
  assert.deepEqual(parseWordList(text, false), parseWordList(text, true));
});

test('Chinese without parentheses supports inline, TSV, numeric tones and missing translations', () => {
  const rows = parseWordList('日 rì число, день\n进 jin4\tвходить\n学期 xuéqī — семестр\n星星 xīngxing\n茶 chá\nчай');
  assert.deepEqual(rows.slice(0, 3).map((row) => [row.sourceText, row.reading, row.translation]), [
    ['日', 'rì', 'число, день'], ['进', 'jin4', 'входить'], ['学期', 'xuéqī', 'семестр'],
  ]);
  assert.equal(rows[3].parseError, true);
  assert.equal(rows[4].sourceText, '茶'); assert.equal(rows[4].translation, 'чай');
});

test('different language lists share paired lines and script boundaries without splitting phrases', () => {
  const rows = parseWordList('give up\nсдаваться\nكتاب\nкнига\na piece of cake проще простого\n日本語 — японский язык');
  assert.deepEqual(rows.map((row) => [row.sourceText, row.translation]), [
    ['give up', 'сдаваться'], ['كتاب', 'книга'], ['a piece of cake', 'проще простого'], ['日本語', 'японский язык'],
  ]);
  assert.ok(rows.every((row) => !row.parseError));
  assert.equal(looksLikeChinese(rows), false);
  assert.equal(parseWordList('arbitrary text without a translation')[0].parseError, true);
});

test('explicit IPA and reading columns are preserved for non-Chinese languages', () => {
  const rows = parseWordList('hello [həˈləʊ] привет\nworld [wɜːld]\nмир\nكتاب\tkitāb\tкнига');
  assert.deepEqual(rows.map((row) => [row.sourceText, row.reading, row.translation]), [
    ['hello', 'həˈləʊ', 'привет'], ['world', 'wɜːld', 'мир'], ['كتاب', 'kitāb', 'книга'],
  ]);
  assert.ok(rows.every((row) => !row.parseError));
});
