import test from 'node:test';
import assert from 'node:assert/strict';
import type { Card, ReviewHistory, SessionOptions } from '../src/domain/models.ts';
import { answerMatches, normalizePinyin } from '../src/domain/answer-checker.ts';
import { makePracticeItem } from '../src/domain/practice-items.ts';
import { selectPracticeCards } from '../src/domain/scheduler.ts';

const options: SessionOptions = { language: 'en', languageName: 'Английский', writingDirection: 'ltr', direction: 'to-native', size: 20, showImages: false, chinesePrompt: 'both' };
const emptyHistory: ReviewHistory = { sessions: [], answers: [] };
function card(id: string, values: Partial<Card> = {}): Card {
  return { id, sourceLanguage: 'en', targetLanguage: 'ru', sourceText: 'huge', translations: ['огромный'], transcription: null, note: null, example: null,
    status: 'learning', partsOfSpeech: [], forms: [], assets: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', deletedAt: null, revision: 1, ...values };
}
function chinese(reading = 'xuéxí'): Card {
  return card('zh-card', { sourceLanguage: 'zh', sourceText: '学习', translations: ['учиться'],
    forms: reading ? [{ id: 'form', cardId: 'zh-card', role: 'reading', text: reading, notation: 'pinyin', script: 'Latn', metadata: {}, createdAt: '', updatedAt: '', deletedAt: null, revision: 1 }] : [] });
}

test('text answers ignore case and excess whitespace but use explicit accepted variants', () => {
  assert.equal(answerMatches('  GIVE   UP! ', [{ text: 'give up', kind: 'text' }]), true);
  assert.equal(answerMatches('громадный', [{ text: 'огромный', kind: 'text' }]), false);
  assert.equal(answerMatches('громадный', [{ text: 'огромный', kind: 'text' }, { text: 'громадный', kind: 'text' }]), true);
  assert.equal(answerMatches('', [{ text: '', kind: 'text' }]), false);
});

test('a translation accepts each comma-separated meaning and its full original value', () => {
  for (const translation of ['число, день', 'после полудня, вторая половина дня', 'чашка, стакан']) {
    const item = makePracticeItem(card('word', { translations: [translation] }), options)!;
    for (const answer of [...translation.split(','), translation]) assert.equal(answerMatches(answer, item.acceptedAnswers), true, answer);
    assert.equal(answerMatches('совсем другое слово', item.acceptedAnswers), false);
  }
  const item = makePracticeItem(card('word', { translations: ['число , день'] }), options)!;
  assert.equal(answerMatches('число , день', item.acceptedAnswers), true);
});

test('parenthesized translation notes are optional and never become standalone answers', () => {
  const item = makePracticeItem(card('word', { translations: ['это (местоимение), тот (указательное)'] }), options)!;
  for (const answer of ['это', 'это (местоимение)', 'тот', 'тот (указательное)', 'это, тот', 'это (местоимение), тот (указательное)']) {
    assert.equal(answerMatches(answer, item.acceptedAnswers), true, answer);
  }
  for (const wrong of ['', 'местоимение', 'указательное', 'этот']) assert.equal(answerMatches(wrong, item.acceptedAnswers), false, wrong);
});

test('commas in notes do not create meanings and nested notes can be omitted', () => {
  const translation = 'счётное слово (например, для денег (юань, рубль))';
  const item = makePracticeItem(card('word', { translations: [translation] }), options)!;
  for (const answer of [translation, 'счетное слово']) assert.equal(answerMatches(answer, item.acceptedAnswers), true);
  for (const answer of ['рубль', 'юань', 'например', 'для денег']) assert.equal(answerMatches(answer, item.acceptedAnswers), false);
  const malformed = makePracticeItem(card('word', { translations: ['это (пояснение'] }), options)!;
  assert.equal(answerMatches('это', malformed.acceptedAnswers), false);
  assert.equal(answerMatches('это (пояснение', malformed.acceptedAnswers), true);
});

test('relaxed translation matching leaves source spelling and stored translations intact', () => {
  const word = card('word', { sourceText: 'give up (on), quit', translations: ['бросать, сдаваться (глагол)'] });
  const before = JSON.stringify(word);
  const item = makePracticeItem(word, { ...options, direction: 'to-foreign' })!;
  assert.equal(answerMatches('quit', item.acceptedAnswers), false);
  assert.equal(answerMatches('give up, quit', item.acceptedAnswers), false);
  assert.equal(answerMatches('give up (on), quit', item.acceptedAnswers), true);
  assert.equal(item.prompt, 'бросать, сдаваться (глагол)');
  assert.equal(JSON.stringify(word), before);
});

test('Russian е and ё are equivalent without discarding accents in other languages', () => {
  assert.equal(answerMatches('счётное слово', [{ text: 'счетное слово', kind: 'text' }]), true);
  assert.equal(answerMatches('СЧЕТНОЕ СЛОВО', [{ text: 'счётное слово', kind: 'text' }]), true);
  assert.equal(answerMatches('cafe', [{ text: 'café', kind: 'text' }]), false);
  assert.equal(answerMatches('xiang', [{ text: 'xiǎng', kind: 'pinyin' }]), false);
});

test('all numbered tone examples match their written tones', () => {
  for (const [numeric, marked] of [
    ['xiang3', 'xiǎng'], ['he1', 'hē'], ['cha2', 'chá'], ['chi1', 'chī'], ['mi3fan4', 'mǐfàn'],
    ['xia4wu3', 'xiàwǔ'], ['shang1dian4', 'shāngdiàn'], ['mai3', 'mǎi'], ['ge4', 'gè'],
    ['bei1zi5', 'bēizi'], ['zhe4', 'zhè'], ['duo1shao5', 'duōshao'], ['qian2', 'qián'],
    ['kuai4', 'kuài'], ['na4', 'nà'], ['xue2xi2', 'xuéxí'], ['liu2', 'liú'], ['gui3', 'guǐ'], ['ou3', 'ǒu'],
  ]) assert.equal(answerMatches(numeric, [{ text: marked, kind: 'pinyin' }]), true, numeric);
});

test('pinyin tones are required and an incorrect tone never passes', () => {
  const expected = [{ text: 'xiǎng', kind: 'pinyin' as const }];
  for (const wrong of ['xiang', 'xiang1', 'xiáng', 'xiang4', 'xiǎng4', 'xiang6', '']) assert.equal(answerMatches(wrong, expected), false, wrong);
  assert.equal(normalizePinyin('???'), null);
  assert.equal(answerMatches('???', [{ text: '???', kind: 'pinyin' }]), false);
});

test('pinyin accepts spaces, numeric neutral tones and ü keyboard variants', () => {
  for (const text of ['xue2 xi2', ' XUÉ XÍ ', 'xuéxí']) assert.equal(answerMatches(text, [{ text: 'xue2xi2', kind: 'pinyin' }]), true);
  for (const text of ['lü4', 'lv4', 'lu:4', 'lǜ']) assert.equal(answerMatches(text, [{ text: 'lǜ', kind: 'pinyin' }]), true);
  assert.notEqual(normalizePinyin('nu3'), normalizePinyin('nü3'));
});

test('Chinese prompts offer three presentations with the same Russian answer', () => {
  const word = chinese();
  const base = { ...options, language: 'zh' };
  assert.equal(makePracticeItem(word, { ...base, chinesePrompt: 'pinyin' })?.prompt, 'xuéxí');
  assert.equal(makePracticeItem(word, { ...base, chinesePrompt: 'characters' })?.prompt, '学习');
  assert.equal(makePracticeItem(word, { ...base, chinesePrompt: 'both' })?.prompt, '学习\nxuéxí');
  assert.equal(makePracticeItem(chinese(''), { ...base, chinesePrompt: 'pinyin' }), null);
  assert.notEqual(makePracticeItem(chinese(''), { ...base, chinesePrompt: 'characters' }), null);
});

test('Russian-to-Chinese accepts both characters and toned pinyin', () => {
  const item = makePracticeItem(chinese(), { ...options, language: 'zh', direction: 'to-foreign' })!;
  assert.equal(item.prompt, 'учиться');
  assert.equal(answerMatches('学习', item.acceptedAnswers), true);
  assert.equal(answerMatches('xue2xi2', item.acceptedAnswers), true);
  assert.equal(answerMatches('xuexi', item.acceptedAnswers), false);
});

test('new languages use their own spelling and alternate forms without Chinese requirements', () => {
  const word = card('ar', { sourceLanguage: 'ar', sourceText: 'كتاب', translations: ['книга'] });
  const item = makePracticeItem(word, { ...options, language: 'ar', direction: 'to-foreign', writingDirection: 'rtl' })!;
  assert.equal(answerMatches('كتاب', item.acceptedAnswers), true);
  assert.equal(answerMatches('книга', item.acceptedAnswers), false);
  assert.equal(makePracticeItem(card('deleted', { deletedAt: '2026-01-01' }), options), null);
});

test('a session starts with the newest unseen word and contains at most 20 unique cards', () => {
  const cards = Array.from({ length: 30 }, (_, index) => card(`card-${index}`, { createdAt: `2026-02-${String(index + 1).padStart(2, '0')}T00:00:00Z` }));
  cards.push(card('deleted', { deletedAt: '2026-01-01' }));
  const selected = selectPracticeCards(cards, emptyHistory, 'to-native', 20, () => 0.5);
  assert.equal(selected.length, 20);
  assert.equal(selected[0].id, 'card-29');
  assert.equal(new Set(selected.map((word) => word.id)).size, 20);
  assert.ok(!selected.some((word) => word.id === 'deleted'));
  assert.equal(selectPracticeCards(cards.slice(0, 3), emptyHistory, 'to-native').length, 3);
});

test('successful words occur less often than skipped words in following sessions', () => {
  const sessions = Array.from({ length: 20 }, (_, index) => ({ number: index + 1, createdAt: `2026-02-${String(index + 1).padStart(2, '0')}` }));
  const history: ReviewHistory = { sessions, answers: [
    ...sessions.map((session) => ({ cardId: 'strong', direction: 'to-native' as const, outcome: 'correct' as const, sessionNumber: session.number })),
    { cardId: 'weak', direction: 'to-native', outcome: 'skipped', sessionNumber: 20 },
  ] };
  let weak = 0;
  for (let sample = 0; sample < 1000; sample++) {
    if (selectPracticeCards([card('strong'), card('weak')], history, 'to-native', 1, () => sample / 1000)[0].id === 'weak') weak++;
  }
  assert.ok(weak > 950, String(weak));
});

test('known words wait for other sessions, return rarely, and have a per-session cap', () => {
  const known = [card('a', { status: 'known' }), card('b', { status: 'known' })];
  assert.equal(selectPracticeCards(known, emptyHistory, 'to-native').length, 0);
  const history: ReviewHistory = { sessions: Array.from({ length: 8 }, (_, index) => ({ number: index + 1, createdAt: `2026-02-${index + 10}` })), answers: [] };
  assert.equal(selectPracticeCards(known, history, 'to-native', 20, () => 0).length, 1);
  assert.equal(selectPracticeCards([card('new-known', { status: 'known', updatedAt: '2026-03-01' })], history, 'to-native').length, 0);
  history.answers.push({ cardId: 'a', direction: 'to-foreign', outcome: 'correct', sessionNumber: 8 });
  assert.equal(selectPracticeCards([known[0]], history, 'to-native').length, 0);
});

test('the opposite translation direction has independent learning history', () => {
  const history: ReviewHistory = { sessions: [{ number: 1, createdAt: '2026-02-01' }], answers: [{ cardId: 'newer', direction: 'to-native', outcome: 'correct', sessionNumber: 1 }] };
  const words = [card('older'), card('newer', { createdAt: '2026-01-02' })];
  assert.equal(selectPracticeCards(words, history, 'to-foreign', 1)[0].id, 'newer');
  assert.equal(selectPracticeCards(words, history, 'to-native', 1)[0].id, 'older');
});
