import type { AcceptedAnswer } from './models';

export function normalizeTextAnswer(text: string): string {
  return text.normalize('NFKC').toLocaleLowerCase('ru').trim()
    .replace(/ё/gu, 'е').replace(/\s+/gu, ' ').replace(/[.!?。！？…]+$/u, '').trim();
}

const toneMarks = ['', '\u0304', '\u0301', '\u030c', '\u0300'];

function markSyllable(syllable: string, tone: number): string | null {
  // Reject contradictory mixed notation, e.g. xiǎng4.
  if (/[\u0300\u0301\u0304\u030c]/u.test(syllable.normalize('NFD'))) return null;
  if (tone === 0 || tone === 5) return syllable;
  const letters = [...syllable];
  let index = letters.indexOf('a');
  if (index < 0) index = letters.indexOf('e');
  if (index < 0) index = letters.indexOf('ê');
  if (index < 0 && syllable.includes('ou')) index = letters.indexOf('o');
  if (index < 0) {
    for (let position = letters.length - 1; position >= 0; position--) {
      if ('aeiouüê'.includes(letters[position])) { index = position; break; }
    }
  }
  if (index < 0) index = letters.findIndex((letter) => letter === 'm' || letter === 'n');
  if (index < 0) return null;
  letters[index] = `${letters[index]}${toneMarks[tone]}`;
  return letters.join('').normalize('NFC');
}

/** Convert numbered tones to marks, then compare exact tone-bearing spelling. */
export function normalizePinyin(text: string): string | null {
  let invalid = false;
  const normalized = normalizeTextAnswer(text).normalize('NFC')
    .replace(/u:|v/gu, 'ü')
    .replace(/([\p{Script=Latin}\p{Mark}]+)([0-5])/gu, (_match, syllable: string, digit: string) => {
      const marked = markSyllable(syllable, Number(digit));
      if (marked === null) { invalid = true; return ''; }
      return marked;
    })
    .replace(/[\s'’·-]+/gu, '').normalize('NFC');
  if (invalid || !normalized || !/^[\p{Script=Latin}\p{Mark}]+$/u.test(normalized)) return null;
  return normalized;
}

export function answerMatches(input: string, answers: readonly AcceptedAnswer[]): boolean {
  if (!input.trim()) return false;
  return answers.some((answer) => {
    if (answer.kind === 'pinyin') {
      const actual = normalizePinyin(input);
      const expected = normalizePinyin(answer.text);
      return actual !== null && expected !== null && actual === expected;
    }
    return normalizeTextAnswer(input) === normalizeTextAnswer(answer.text);
  });
}
