import type { PrintableCard } from './model';

export type CellSize = 15 | 20 | 25;
export type WorksheetMode = 'blank' | 'guided' | 'trace';
export type WorksheetFont = 'kaiti' | 'system';
export interface WorksheetOptions {
  cellSize: CellSize;
  font: WorksheetFont;
  mode: WorksheetMode;
  rows: number;
  rowsByCard: Record<string, number>;
  showReading: boolean;
  showTranslation: boolean;
}
export interface WorksheetBlock {
  card: PrintableCard;
  characters: string[];
  rows: number;
  height: number;
}
export interface WorksheetPage { blocks: WorksheetBlock[] }
export interface WorksheetDocument {
  options: WorksheetOptions;
  columns: number;
  headerHeight: number;
  pages: WorksheetPage[];
  issues: Array<{ id: string; source: string }>;
}
export interface WorksheetCell { text: string; ink: 'black' | 'gray' | 'empty' }
export const WORKSHEET_WIDTH = 200;
export const WORKSHEET_HEIGHT = 285;
export const WORD_GAP = 4;
export const defaultWorksheetOptions = (): WorksheetOptions => ({ cellSize: 20, font: 'kaiti', mode: 'blank', rows: 1, rowsByCard: {}, showReading: true, showTranslation: true });
export function worksheetHeaderHeight(options: Pick<WorksheetOptions, 'showTranslation'>): number { return options.showTranslation ? 16 : 9; }
export function maxWorksheetRows(options: Pick<WorksheetOptions, 'cellSize' | 'showTranslation'>): number {
  return Math.floor((WORKSHEET_HEIGHT - worksheetHeaderHeight(options)) / options.cellSize);
}
export function normalizeWorksheetOptions(options: WorksheetOptions): WorksheetOptions {
  const max = maxWorksheetRows(options);
  const clamp = (rows: number) => Number.isFinite(rows) ? Math.max(1, Math.min(max, Math.floor(rows))) : 1;
  return { ...options, rows: clamp(options.rows), rowsByCard: Object.fromEntries(Object.entries(options.rowsByCard).map(([id, rows]) => [id, clamp(rows)])) };
}
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null;
/** Preserve supplementary characters and variation selectors; spaces have no writing cell. */
export function worksheetCharacters(source: string): string[] {
  const normalized = source.normalize('NFC');
  if (segmenter) return [...segmenter.segment(normalized)].map(({ segment }) => segment).filter((character) => character.trim());
  const result: string[] = [];
  for (const character of Array.from(normalized)) {
    if (!character.trim()) continue;
    if (result.length && /[\p{Mark}\u{E0100}-\u{E01EF}]/u.test(character)) result[result.length - 1] += character;
    else result.push(character);
  }
  return result;
}
export function makeWorksheetDocument(cards: readonly PrintableCard[], input: WorksheetOptions): WorksheetDocument {
  const options = normalizeWorksheetOptions(input), headerHeight = worksheetHeaderHeight(options);
  const columns = Math.floor(WORKSHEET_WIDTH / options.cellSize);
  const pages: WorksheetPage[] = [], issues: WorksheetDocument['issues'] = [];
  let used = 0;
  for (const card of cards) {
    const characters = worksheetCharacters(card.source);
    if (!characters.length || characters.length > columns) { issues.push({ id: card.id, source: card.source }); continue; }
    const rows = options.rowsByCard[card.id] ?? options.rows;
    const block = { card, characters, rows, height: headerHeight + rows * options.cellSize };
    if (!pages.length || used + WORD_GAP + block.height > WORKSHEET_HEIGHT) { pages.push({ blocks: [] }); used = 0; }
    const page = pages[pages.length - 1];
    if (page.blocks.length) used += WORD_GAP;
    page.blocks.push(block); used += block.height;
  }
  return { options, headerHeight, columns, pages, issues };
}
/** Repeat complete words only. Spare cells never contain a cut-off fragment of a word. */
export function worksheetCells(characters: readonly string[], columns: number, mode: WorksheetMode): WorksheetCell[] {
  const full = characters.length ? Math.floor(columns / characters.length) * characters.length : 0;
  return Array.from({ length: columns }, (_, index) => {
    if (!characters.length || index >= full) return { text: '', ink: 'empty' };
    const repetition = Math.floor(index / characters.length);
    if (mode === 'trace') return { text: characters[index % characters.length], ink: 'gray' };
    if (repetition === 0) return { text: characters[index], ink: 'black' };
    if (mode === 'guided' && repetition <= 2) return { text: characters[index % characters.length], ink: 'gray' };
    return { text: '', ink: 'empty' };
  });
}
