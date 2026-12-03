/** Render the app's own printable components and fit function for off-screen WebKit QA. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { PrintSheets } from '../src/features/printing/PrintSheets';
import { PRINT_STYLES } from '../src/features/printing/styles';
import { fitPrintText } from '../src/features/printing/fit-text';
import type { CardPrintJob } from '../src/features/printing/model';

const words = ['学习', '你好', '猫', '狗', '山', '水', '朋友', '今天', '明天', '天气', '学校', '老师', '学生', '再见', '汉字', '中文', '书', '很高兴认识你', '鬱', '好好学习，天天向上', '一'];
const job: CardPrintJob = { language: { code: 'zh', name: 'Китайский', direction: 'ltr' }, showReading: true, sides: 'both',
  cards: words.map((word, i) => ({ id: `proof-${i}`, source: word, reading: i === 0 ? 'xuéxí' : i === 18 ? 'yù' : 'pīnyīn', translation: i === 0 ? 'учиться' : i === 19 ? 'Длинный русский перевод, несколько значений (пояснение), чтобы проверить перенос строк.' : `Проверка перевода ${i + 1}` })) };
const arabic: CardPrintJob = { language: { code: 'ar', name: 'Арабский', direction: 'rtl' }, showReading: false, sides: 'both', cards: [{ id: 'ar', source: 'العربية', reading: '', translation: 'Арабское письмо' }] };
const english: CardPrintJob = { language: { code: 'en', name: 'Английский', direction: 'ltr' }, showReading: false, sides: 'both',
  cards: [
    ['ambiguous', 'неоднозначный'], ['compelling', 'убедительный'], ['conceivable', 'мыслимый, возможный'],
    ['conscientious', 'добросовестный'], ['detrimental', 'вредный, пагубный'], ['discrepancy', 'расхождение, несоответствие'],
    ['feasible', 'осуществимый'], ['fluctuate', 'колебаться'], ['implicit', 'подразумеваемый, неявный'],
    ['inherent', 'присущий, неотъемлемый'], ['plausible', 'правдоподобный'], ['profound', 'глубокий'],
    ['reluctant', 'неохотный, не желающий'], ['resilient', 'стойкий, способный восстанавливаться'],
    ['scrutinise', 'тщательно изучать'], ['subtle', 'тонкий, едва заметный'], ['undermine', 'подрывать'],
    ['unprecedented', 'беспрецедентный'], ['viable', 'жизнеспособный'], ['alleviate', 'облегчать, смягчать'],
  ].map(([source, translation], i) => ({ id: `en-${i}`, source, translation, reading: '' })) };
mkdirSync('tmp/pdfs', { recursive: true });
for (const [name, data] of [['cards-proof', job], ['arabic-proof', arabic], ['english-proof', english]] as const) {
  const body = renderToStaticMarkup(<div className="flashcard-print-output"><PrintSheets job={data} /></div>);
  writeFileSync(`tmp/pdfs/${name}.html`, `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>${PRINT_STYLES}</style></head><body><div id="root"><dialog id="qa-modal"><p>ИНТЕРФЕЙС НЕ ДОЛЖЕН ПОПАСТЬ В PDF</p></dialog></div>${body}<script>window.fitPrintText=${fitPrintText.toString()};</script></body></html>`);
}
