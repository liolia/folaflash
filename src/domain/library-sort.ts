import type { Card } from './models';
import { searchKey } from './search.ts';

export type LibrarySort = 'newest' | 'source' | 'translation';

/** Library browsing order is independent of the practice scheduler. */
export function sortLibraryCards(cards: readonly Card[], sort: LibrarySort, language: string): Card[] {
  let collator: Intl.Collator;
  try {
    collator = new Intl.Collator(sort === 'translation' ? 'ru' : language === 'zh' ? 'en' : language.startsWith('custom-') ? undefined : language,
      { sensitivity: 'base', numeric: true });
  } catch { collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true }); }
  const newest = (left: Card, right: Card) => right.createdAt.localeCompare(left.createdAt);
  function key(card: Card): string {
    if (sort === 'translation') return card.translations[0]?.trim() ?? '';
    if (language === 'zh') return searchKey(card.forms.find((form) => form.role === 'reading' && form.notation === 'pinyin')?.text ?? '');
    return card.sourceText.trim();
  }
  return [...cards].sort((left, right) => {
    if (sort === 'newest') return newest(left, right);
    const a = key(left), b = key(right);
    if (!a || !b) return a ? -1 : b ? 1 : newest(left, right);
    return collator.compare(a, b) || newest(left, right);
  });
}
