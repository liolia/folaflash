/** Synthetic fixtures printed through the same React components, model and WebKit as the app. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorksheetSheets } from '../src/features/printing/WorksheetSheets';
import { PRINT_STYLES } from '../src/features/printing/styles';
import { WORKSHEET_STYLES } from '../src/features/printing/worksheet-styles';
import { fitWorksheetText } from '../src/features/printing/fit-worksheet';
import { defaultWorksheetOptions, makeWorksheetDocument, maxWorksheetRows } from '../src/features/printing/worksheet-model';
import type { CellSize, WorksheetMode, WorksheetOptions } from '../src/features/printing/worksheet-model';
import type { PrintableCard } from '../src/features/printing/model';

const cards = [
  ['我', 'wǒ', 'я'], ['米饭', 'mǐfàn', 'рис'], ['杯子', 'bēizi', 'чашка, стакан'], ['学习', 'xuéxí', 'учиться'],
  ['鬱', 'yù', 'густой, пышный'], ['𠮷', 'jí', 'редкий иероглиф: проверка дополнительной плоскости Unicode'],
  ['我每天早上喝茶', 'wǒ měitiān zǎoshang hē chá', 'Я каждое утро пью чай. Длинная подпись для проверки переносов и свободного места над строкой.'],
].map(([source, reading, translation], i) => ({ id: `writing-${i}`, source, reading, translation }));
mkdirSync('tmp/pdfs', { recursive: true });
const fixtures: Array<{ name: string; cards: PrintableCard[]; options: WorksheetOptions }> = ([15, 20, 25] as CellSize[]).flatMap((cellSize) => (['blank', 'guided', 'trace'] as WorksheetMode[]).map((mode) => ({ name: `worksheets-${cellSize}-${mode}`, cards, options: { ...defaultWorksheetOptions(), cellSize, mode, rowsByCard: { 'writing-1': 2 } } })));
fixtures.push({ name: 'worksheets-boundary', cards: cards.slice(0, 3), options: { ...defaultWorksheetOptions(), cellSize: 25, mode: 'guided', rowsByCard: { 'writing-0': maxWorksheetRows({ cellSize: 25, showTranslation: true }), 'writing-1': 2 } } });
fixtures.push({ name: 'worksheets-no-captions', cards: cards.slice(0, 2), options: { ...defaultWorksheetOptions(), cellSize: 15, rows: 18, showReading: false, showTranslation: false } });
fixtures.push({ name: 'worksheets-caption-overflow', cards: [{ ...cards[0], translation: 'Очень длинная подпись. '.repeat(400) }], options: defaultWorksheetOptions() });
fixtures.push({ name: 'worksheets-system-font', cards: cards.slice(0, 3), options: { ...defaultWorksheetOptions(), font: 'system' } });
for (const fixture of fixtures) {
  const document = makeWorksheetDocument(fixture.cards, fixture.options);
  if (document.issues.length) throw new Error(`Invalid fixture: ${fixture.name}`);
  const body = renderToStaticMarkup(<div className="flashcard-print-output"><WorksheetSheets document={document} /></div>);
  const font = fixture.options.font === 'kaiti' ? '@font-face { font-family: "MezhduDelomKaiTi"; src: url("worksheet-font://localhost/kaiti.ttf") format("truetype"); font-weight: 400; }' : '';
  const checkFont = fixture.options.font === 'kaiti' ? `if (![...document.fonts].some(f => f.family.replaceAll('"', '') === 'MezhduDelomKaiTi' && f.status === 'loaded')) throw new Error('KaiTi did not load from the local protocol');` : '';
  writeFileSync(`tmp/pdfs/${fixture.name}.html`, `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src worksheet-font:"><style>${PRINT_STYLES + WORKSHEET_STYLES + font}</style></head><body><div id="root"><dialog id="qa-modal"><p>ИНТЕРФЕЙС НЕ ДОЛЖЕН ПОПАСТЬ В PDF</p></dialog></div>${body}<script>const fit = ${fitWorksheetText.toString()}; window.fitPrintText=(root)=>{${checkFont}return fit(root);};</script></body></html>`);
}
