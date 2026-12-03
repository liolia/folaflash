import type { Card, StudyLanguage } from '../../domain/models';

export const CARDS_PER_SHEET = 20;
export const CARD_COLUMNS = 4;
export const CARD_ROWS = 5;
export type PrintSide = 'front' | 'back';
export type PrintSides = 'both' | PrintSide;
export interface PrintableCard { id: string; source: string; reading: string; translation: string }
export interface CardPrintJob {
  language: StudyLanguage;
  cards: PrintableCard[];
  showReading: boolean;
  sides: PrintSides;
}
export function makePrintCards(cards: readonly Card[]): PrintableCard[] {
  const unique = [...new Map(cards.filter((card) => !card.deletedAt).map((card) => [card.id, card])).values()];
  return unique.map((card) => ({ id: card.id, source: card.sourceText, translation: card.translations.join(' / '),
    reading: card.forms.find((form) => form.role === 'reading')?.text ?? '' }));
}
export function sheetCount(count: number): number { return Math.ceil(count / CARDS_PER_SHEET); }
export function emptySlots(count: number): number { return count ? (CARDS_PER_SHEET - count % CARDS_PER_SHEET) % CARDS_PER_SHEET : 0; }
/** Portrait, long-edge duplex: mirror columns, keep the same rows and sheet order. */
export function sheetSlots(cards: readonly PrintableCard[], sheet: number, side: PrintSide): Array<PrintableCard | null> {
  return Array.from({ length: CARDS_PER_SHEET }, (_, index) => {
    const sourceIndex = side === 'front' ? index : Math.floor(index / CARD_COLUMNS) * CARD_COLUMNS + CARD_COLUMNS - 1 - index % CARD_COLUMNS;
    return cards[sheet * CARDS_PER_SHEET + sourceIndex] ?? null;
  });
}
export function printPages(job: CardPrintJob): Array<{ sheet: number; side: PrintSide }> {
  const sides: PrintSide[] = job.sides === 'both' ? ['front', 'back'] : [job.sides];
  return Array.from({ length: sheetCount(job.cards.length) }, (_, sheet) => sides.map((side) => ({ sheet, side }))).flat();
}
