export interface ImportRow {
  line: number;
  sourceText: string;
  reading: string;
  translation: string;
  included: boolean;
  parseError: boolean;
}

export const MAX_IMPORT_ROWS = 500;

export function wordKey(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase();
}

interface ClipboardRecord {
  line: number;
  fields: string[];
  tabular: boolean;
  malformed: boolean;
}

/** Read Excel clipboard TSV, including escaped quotes and line breaks in cells. */
function clipboardRecords(text: string): ClipboardRecord[] {
  const records: ClipboardRecord[] = [];
  let fields: string[] = [];
  let cell = '';
  let quoted = false;
  let tabular = false;
  let line = 1;
  let start = 1;
  const input = text.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');

  function finish(malformed = false) {
    const values = [...fields, cell];
    if (values.some((value) => value.trim())) {
      // A single copied Excel cell may itself contain a word/translation pair.
      if (values.length === 1 && values[0].includes('\n') && !malformed) {
        values[0].split('\n').forEach((value, offset) => {
          if (value.trim()) records.push({ line: start + offset, fields: [value], tabular: false, malformed: false });
        });
      } else records.push({ line: start, fields: values, tabular, malformed });
    }
    fields = []; cell = ''; tabular = false;
  }

  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') { cell += '"'; index++; }
      else if (char === '"') quoted = false;
      else { cell += char; if (char === '\n') line++; }
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === '\t') { fields.push(cell); cell = ''; tabular = true; }
    else if (char === '\n') { finish(); line++; start = line; }
    else cell += char;
  }
  finish(quoted);
  return records;
}

function writingWithReading(text: string): { sourceText: string; reading: string; remainder: string } | null {
  // Explicit IPA/reading brackets are supported for every language.
  const bracketed = text.match(/^(.+?)\s*\[([^\[\]\n]+)\](.*)$/u);
  if (bracketed && !/\p{Script=Cyrillic}/u.test(bracketed[1] + bracketed[2]) && /\p{Letter}/u.test(bracketed[1])) {
    return { sourceText: bracketed[1].trim(), reading: bracketed[2].trim(), remainder: bracketed[3].trim() };
  }
  const match = text.match(/^(.*?)\s*[（(]([^()（）]+)[)）](.*)$/u);
  if (match && isChineseSource(match[1]) && /\p{Script=Latin}/u.test(match[2])
    && /^[\p{Script=Latin}\p{Mark}0-5\s'’·:.-]+$/u.test(match[2])) {
    return { sourceText: match[1].trim(), reading: match[2].trim(), remainder: match[3].trim() };
  }
  // Clipboard text often has no parentheses: «日 rì», «星星 xīngxing».
  const bare = text.match(/^([\p{Script=Han}\s·、]+?)\s*([\p{Script=Latin}\p{Mark}0-5\s'’·:.-]+)(.*)$/u);
  if (bare && /\p{Script=Latin}/u.test(bare[2])) {
    return { sourceText: bare[1].trim(), reading: bare[2].trim().replace(/\s+[.-]+$/u, ''), remainder: bare[3].trim() };
  }
  return null;
}

function separateWriting(text: string): { sourceText: string; reading: string } {
  const writing = writingWithReading(text);
  if (writing && !writing.remainder) return { sourceText: writing.sourceText, reading: writing.reading };
  return { sourceText: text.trim(), reading: '' };
}

function isChineseSource(text: string): boolean {
  return /\p{Script=Han}/u.test(text) && !/\p{Script=Cyrillic}/u.test(text);
}

/** Deterministic formats only. Ambiguous/missing translations remain visible errors. */
export function parseWordList(text: string, _chinese = false): ImportRow[] {
  const records = clipboardRecords(text);
  const rows: ImportRow[] = [];
  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    const raw = record.fields[0].trim();
    // Parentheses delimit the reading, so the remaining text is unambiguous.
    // Handle this before splitting dashes: a dash may be part of the translation.
    const inline = !record.tabular && !record.malformed ? writingWithReading(raw) : null;
    const inlineTranslation = inline?.remainder.replace(/^[—–-]\s*/u, '').trim();
    if (inline && inlineTranslation) {
      rows.push({ line: record.line, sourceText: inline.sourceText, reading: inline.reading,
        translation: inlineTranslation, included: true, parseError: false });
      continue;
    }
    const fields = (record.tabular ? record.fields : raw.split(/\s*[—–]\s*|\s+-\s+/u))
      .map((part) => part.trim().replace(/\s*\n\s*/gu, ' '));
    let writing = separateWriting(fields[0] ?? '');
    const validColumns = fields.length === 2 || (fields.length === 3
      && !/\p{Script=Cyrillic}/u.test(fields[1]) && /\p{Script=Cyrillic}/u.test(fields[2]));
    let translation = validColumns ? fields[fields.length - 1] : '';
    let parseError = record.malformed || !validColumns;

    if (!record.tabular && fields.length === 1 && !record.malformed) {
      // Different scripts provide a safe boundary without changing a phrase's spaces.
      const sameLine = raw.match(/^(.+?)\s+([\p{Script=Cyrillic}].*)$/u);
      if (sameLine && !/\p{Script=Cyrillic}/u.test(sameLine[1]) && !/[()（）]/u.test(sameLine[1])) {
        writing = separateWriting(sameLine[1]);
        translation = sameLine[2].trim(); parseError = false;
      }
      const next = records[index + 1];
      // Cyrillic identifies the app's current native language. Never consume the
      // next Chinese word when the current translation was accidentally omitted.
      if (!translation && !/\p{Script=Cyrillic}/u.test(raw) && /\p{Letter}/u.test(raw)
        && next && !next.tabular && !next.malformed && /^\s*\p{Script=Cyrillic}/u.test(next.fields[0])
        && !/\p{Script=Han}/u.test(next.fields[0])) {
        translation = next.fields[0].trim();
        parseError = false;
        index++;
      }
    }
    let reading = validColumns && fields.length === 3 ? fields[1] : writing.reading;
    if (reading) reading = reading.replace(/^[（(]([^()（）]+)[)）]$/u, '$1').trim();
    rows.push({ line: record.line, sourceText: writing.sourceText, reading, translation, included: true, parseError });
  }
  return rows;
}

/** A useful hint, not universal language identification (Han is shared by languages). */
export function looksLikeChinese(rows: readonly ImportRow[]): boolean {
  return rows.some((row) => /^[\p{Script=Han}\s·、]+$/u.test(row.sourceText)
    && /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ1-4]/iu.test(row.reading));
}

export function duplicateRows(rows: readonly ImportRow[], existingWords: readonly string[]): Set<number> {
  const seen = new Set(existingWords.map(wordKey));
  const duplicates = new Set<number>();
  rows.forEach((row, index) => {
    const key = wordKey(row.sourceText);
    if (key && seen.has(key)) duplicates.add(index);
    // Excluded lines do not make a later included line a duplicate.
    if (key && row.included) seen.add(key);
  });
  return duplicates;
}
