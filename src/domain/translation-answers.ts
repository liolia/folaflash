/** Stored Russian meanings use top-level commas; commas inside notes are literal. */
function splitMeanings(text: string): string[] {
  const result: string[] = [];
  let start = 0;
  let depth = 0;
  for (let index = 0; index < text.length; index++) {
    if (text[index] === '(') depth++;
    else if (text[index] === ')' && depth > 0) depth--;
    else if (text[index] === ',' && depth === 0) {
      result.push(text.slice(start, index)); start = index + 1;
    }
  }
  result.push(text.slice(start));
  return result;
}

function withoutNotes(text: string): string {
  let result = '';
  let start = 0;
  let depth = 0;
  for (let index = 0; index < text.length; index++) {
    if (text[index] === '(') {
      if (depth === 0) result += text.slice(start, index);
      depth++;
    } else if (text[index] === ')' && depth > 0) {
      depth--;
      if (depth === 0) { result += ' '; start = index + 1; }
    }
  }
  // An unfinished note is not safe to remove.
  if (depth > 0) return text;
  return (result + text.slice(start)).replace(/\s+,/gu, ',');
}

/** Expand only translations, leaving foreign spelling and tone checks untouched. */
export function translationAnswers(text: string): string[] {
  const normalized = text.normalize('NFKC').trim();
  const meanings = splitMeanings(normalized);
  return [...new Set([normalized, withoutNotes(normalized), ...meanings.flatMap((meaning) => [meaning, withoutNotes(meaning)])]
    .map((value) => value.trim().replace(/\s+/gu, ' '))
    .filter(Boolean))];
}
